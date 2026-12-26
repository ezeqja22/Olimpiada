"""Storage SDK failures are visible to operators without disclosing credentials."""
from io import BytesIO
from unittest.mock import Mock

import pytest
from botocore.exceptions import ClientError, EndpointConnectionError, NoCredentialsError

import file_storage


@pytest.fixture
def configured(monkeypatch):
    for setting in file_storage.SETTINGS:
        monkeypatch.setenv(setting, "test")
    client = Mock()
    monkeypatch.setattr(file_storage, "_client", client)
    return client


@pytest.mark.parametrize("code,status,reason", [
    ("AccessDenied", 403, "authorization"),
    ("SignatureDoesNotMatch", 403, "authorization"),
    ("NoSuchBucket", 404, "bucket"),
    ("EntityTooLarge", 400, "limit"),
    ("UnsupportedMediaType", 415, "media_type"),
    ("unexpected-provider-code", 507, "limit"),
    ("unexpected-provider-code", 503, "unavailable"),
])
def test_s3_failures_have_safe_diagnostics(configured, caplog, code, status, reason):
    configured.put_object.side_effect = ClientError({
        "Error": {"Code": code, "Message": "secret-provider-message"},
        "ResponseMetadata": {"HTTPStatusCode": status},
    }, "PutObject")
    with pytest.raises(file_storage.StorageError) as caught:
        file_storage.put("library", b"private-file-bytes", "application/pdf")
    assert caught.value.reason == reason
    assert "put_object failed" in caplog.text
    assert f"reason={reason}" in caplog.text
    assert f"http_status={status}" in caplog.text
    assert "secret-provider-message" not in caplog.text
    assert "private-file-bytes" not in caplog.text
    assert "secret-provider-message" not in str(caught.value)


def test_storage_token_whitespace_is_normalized(configured, monkeypatch):
    monkeypatch.setenv("S3_PRIVATE_BUCKET", "  private-bucket\n")
    key = file_storage.put("library", b"book", "application/pdf")
    configured.put_object.assert_called_once_with(Bucket="private-bucket", Key=key,
                                                 Body=b"book", ContentType="application/pdf")
    monkeypatch.setenv("S3_PRIVATE_BUCKET", " \n ")
    assert not file_storage.is_configured()
    with pytest.raises(file_storage.StorageError) as caught:
        file_storage.put("library", b"book", "application/pdf")
    assert caught.value.reason == "configuration"


def test_client_construction_error_is_contained(configured, monkeypatch, caplog):
    monkeypatch.setattr(file_storage, "_client", None)
    monkeypatch.setattr("boto3.client", Mock(side_effect=ValueError("secret-endpoint")))
    with pytest.raises(file_storage.StorageError) as caught:
        file_storage.put("courses", b"notes", "application/pdf")
    assert caught.value.reason == "configuration"
    assert "configuration is invalid" in caplog.text
    assert "secret-endpoint" not in caplog.text


@pytest.mark.parametrize("failure,reason", [
    (EndpointConnectionError(endpoint_url="https://secret-endpoint.example"), "unavailable"),
    (NoCredentialsError(), "authorization"),
])
def test_sdk_failures_are_contained_even_during_client_initialization(configured, monkeypatch, caplog, failure, reason):
    monkeypatch.setattr(file_storage, "_client", None)
    monkeypatch.setattr("boto3.client", Mock(side_effect=failure))
    with pytest.raises(file_storage.StorageError) as caught:
        file_storage.put("courses", b"notes", "application/pdf")
    assert caught.value.reason == reason
    assert "secret-endpoint" not in caplog.text


def test_successful_read_closes_the_response_and_delete_keeps_same_key(configured):
    key = file_storage.put("courses", b"notes", "application/pdf")
    body = BytesIO(b"notes")
    configured.get_object.return_value = {"Body": body}
    assert file_storage.get(key) == b"notes"
    assert body.closed
    file_storage.delete(key)
    configured.delete_object.assert_called_once_with(Bucket="test", Key=key)
