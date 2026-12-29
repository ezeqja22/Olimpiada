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
    """A storage failure with a safe category, never the provider's raw message."""

    def __init__(self, message="File storage is unavailable", *, reason="unavailable"):
        super().__init__(message)
        self.reason = reason


def _setting(name):
    # Credentials, region, bucket and endpoint are tokens/URLs, not free text.
    # Pasting them into a deployment variable must not introduce whitespace.
    return os.getenv(name, "").strip()


def is_configured():
    return all(_setting(name) for name in SETTINGS)


# What a member may read when an upload fails, by StorageError.reason.
UPLOAD_ADVICE = {
    "authorization": "Shërbimi i ruajtjes nuk e autorizoi ngarkimin. Kontakto administratorin.",
    "bucket": "Hapësira e ruajtjes nuk u gjet. Kontakto administratorin.",
    "configuration": "Ruajtja e skedarëve nuk është konfiguruar saktë. Kontakto administratorin.",
    "limit": "Shërbimi i ruajtjes nuk e pranoi madhësinë e skedarit ose ka arritur kufirin e hapësirës.",
    "media_type": "Shërbimi i ruajtjes nuk e pranon këtë lloj skedari. Kontakto administratorin.",
}


def upload_advice(exc):
    return UPLOAD_ADVICE.get(
        exc.reason, "Shërbimi i ruajtjes nuk është i disponueshëm. Provo përsëri ose kontakto administratorin.")


_client = None
_client_lock = Lock()


def _storage():
    global _client
    missing = [name for name in SETTINGS if not _setting(name)]
    if missing:
        logger.warning("Private file storage configuration is incomplete: %s", ", ".join(missing))
        raise StorageError("File storage is not configured", reason="configuration")
    with _client_lock:
        if _client is None:
            import boto3
            from botocore.config import Config
            try:
                _client = boto3.client(
                    "s3", endpoint_url=_setting("S3_ENDPOINT_URL"), region_name=_setting("S3_REGION"),
                    aws_access_key_id=_setting("S3_ACCESS_KEY_ID"),
                    aws_secret_access_key=_setting("S3_SECRET_ACCESS_KEY"),
                    config=Config(signature_version="s3v4", s3={"addressing_style": "path"},
                                  connect_timeout=10, read_timeout=60, retries={"max_attempts": 2},
                                  # S3-compatible services do not all accept the newer default checksums.
                                  request_checksum_calculation="when_required",
                                  response_checksum_validation="when_required"))
            except ValueError:
                # SDK validation errors can include the endpoint or other settings.
                logger.warning("Private file storage configuration is invalid")
                raise StorageError("File storage configuration is invalid", reason="configuration") from None
        return _client


# Only known provider codes are logged. The provider's error text, bucket URL,
# object key, request headers, credentials and contents are never logged here.
_ERROR_REASONS = {
    "AccessDenied": "authorization",
    "InvalidAccessKeyId": "authorization",
    "SignatureDoesNotMatch": "authorization",
    "InvalidToken": "authorization",
    "ExpiredToken": "authorization",
    "AuthorizationHeaderMalformed": "authorization",
    "NoSuchBucket": "bucket",
    "NoSuchKey": "missing_object",
    "EntityTooLarge": "limit",
    "PayloadTooLarge": "limit",
    "QuotaExceeded": "limit",
    "StorageLimitExceeded": "limit",
    "UnsupportedMediaType": "media_type",
    "InvalidMimeType": "media_type",
    "InvalidRequest": "provider_request",
    "InvalidArgument": "provider_request",
    "SlowDown": "unavailable",
    "ServiceUnavailable": "unavailable",
    "InternalError": "unavailable",
}


def _failure(operation, exc):
    from botocore.exceptions import ClientError, NoCredentialsError, PartialCredentialsError
    code, status = "none", None
    reason = "unavailable"
    if isinstance(exc, ClientError):
        response = exc.response
        raw_code = response.get("Error", {}).get("Code")
        code = raw_code if isinstance(raw_code, str) and raw_code in _ERROR_REASONS else "unrecognized"
        status = response.get("ResponseMetadata", {}).get("HTTPStatusCode")
        status = status if isinstance(status, int) else None
        reason = _ERROR_REASONS.get(code)
        if reason is None:
            reason = {401: "authorization", 403: "authorization", 413: "limit",
                      415: "media_type", 507: "limit"}.get(status, "unavailable")
            if status == 404:
                reason = "bucket" if operation == "put_object" else "missing_object"
    elif isinstance(exc, (NoCredentialsError, PartialCredentialsError)):
        reason = "authorization"
    logger.warning("Private storage %s failed: reason=%s s3_code=%s http_status=%s",
                   operation, reason, code, status)
    return StorageError(reason=reason)


def _run(operation, **arguments):
    from botocore.exceptions import BotoCoreError, ClientError
    try:
        client = _storage()
        result = getattr(client, operation)(Bucket=_setting("S3_PRIVATE_BUCKET"), **arguments)
        if operation == "get_object":
            body = result["Body"]
            try:
                return body.read()
            finally:
                body.close()
        return result
    except StorageError:
        raise
    except (BotoCoreError, ClientError, OSError) as exc:
        # The original exception can contain sensitive configuration. Its safe
        # category is sufficient for the API and an operator's diagnosis.
        raise _failure(operation, exc) from None


def put(folder, content, content_type):
    """Store new content under a fresh name and return that name."""
    key = f"{folder}/{uuid4()}"
    _run("put_object", Key=key, Body=content, ContentType=content_type)
    return key


def get(key):
    return _run("get_object", Key=key)


def delete(key):
    """Best effort: a file that stays behind wastes space but is never served."""
    try:
        _run("delete_object", Key=key)
    except StorageError:
        # _run already recorded the safe reason; do not log the object key.
        logger.warning("Could not delete stored file")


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
