"""Private files (books, class materials) kept in S3-compatible storage, not in the database.

Production uses the private Supabase bucket through its S3 endpoint. Nothing here is
public: callers authorize the reader first, then hand over the bytes themselves.
"""
import logging
import os
from pathlib import Path
import tempfile
from threading import Lock
from uuid import uuid4

logger = logging.getLogger(__name__)
SETTINGS = ("S3_PRIVATE_BUCKET", "S3_ENDPOINT_URL", "S3_REGION", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY")


class StorageError(Exception):
    """The storage is missing, refused the request, or did not answer."""


def is_configured():
    return all(os.getenv(name) for name in SETTINGS)


_client = None
_client_lock = Lock()


def _storage():
    global _client
    if not is_configured():
        raise StorageError("File storage is not configured")
    with _client_lock:
        if _client is None:
            import boto3
            from botocore.config import Config
            _client = boto3.client(
                "s3", endpoint_url=os.environ["S3_ENDPOINT_URL"], region_name=os.environ["S3_REGION"],
                aws_access_key_id=os.environ["S3_ACCESS_KEY_ID"],
                aws_secret_access_key=os.environ["S3_SECRET_ACCESS_KEY"],
                config=Config(signature_version="s3v4", s3={"addressing_style": "path"},
                              connect_timeout=10, read_timeout=60, retries={"max_attempts": 2},
                              # S3-compatible services do not all accept the newer default checksums.
                              request_checksum_calculation="when_required",
                              response_checksum_validation="when_required"))
        return _client


def _run(action, **arguments):
    from botocore.exceptions import BotoCoreError, ClientError
    client = _storage()
    try:
        return action(client, Bucket=os.environ["S3_PRIVATE_BUCKET"], **arguments)
    except (BotoCoreError, ClientError, OSError) as exc:
        raise StorageError(str(exc)) from exc


def put(folder, content, content_type):
    """Store new content under a fresh name and return that name."""
    key = f"{folder}/{uuid4()}"
    _run(lambda client, **kw: client.put_object(**kw), Key=key, Body=content, ContentType=content_type)
    return key


def get(key):
    return _run(lambda client, **kw: client.get_object(**kw)["Body"].read(), Key=key)


def delete(key):
    """Best effort: a file that stays behind wastes space but is never served."""
    try:
        _run(lambda client, **kw: client.delete_object(**kw), Key=key)
    except StorageError:
        logger.warning("Could not delete stored file %s", key)


class DiskCache:
    """Recently read files, so turning pages does not download the whole book again."""

    def __init__(self, folder, max_bytes=300 * 1024 * 1024):
        self.folder = Path(folder)
        self.max_bytes = max_bytes
        self.lock = Lock()

    def read(self, key):
        path = self.folder / key.replace("/", "_")
        try:
            content = path.read_bytes()
            os.utime(path)
            return content
        except OSError:
            pass
        content = get(key)
        try:
            self._keep(path, content)
        except OSError:
            logger.warning("Could not keep a temporary copy of a stored file")
        return content

    def _keep(self, path, content):
        with self.lock:
            self.folder.mkdir(mode=0o700, parents=True, exist_ok=True)
            kept = sorted((entry.stat().st_mtime, entry.stat().st_size, entry) for entry in self.folder.iterdir())
            size = sum(row[1] for row in kept)
            for _, length, entry in kept:
                if size + len(content) <= self.max_bytes:
                    break
                entry.unlink(missing_ok=True)
                size -= length
            if len(content) > self.max_bytes:
                return
            temporary = path.with_name(path.name + ".part")
            temporary.write_bytes(content)
            temporary.replace(path)


disk_cache = DiskCache(Path(tempfile.gettempdir()) / "olimpiada-files")
