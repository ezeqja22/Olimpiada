"""Uploaded class files, book storage, and editing or removing what a teacher published."""
from datetime import datetime, timedelta
from io import BytesIO
import json
from zipfile import ZipFile

import pytest

import file_storage
from models import CourseAttempt, CourseFile, CourseItem, LibraryFile
from test_learning_access import ROOM, actors, lesson  # noqa: F401

PDF = b"%PDF-1.4 class notes"


class FakeStorage:
    def __init__(self):
        self.objects, self.reads = {}, 0

    def put_object(self, Bucket, Key, Body, ContentType):
        self.objects[Key] = Body

    def get_object(self, Bucket, Key):
        self.reads += 1
        return {"Body": BytesIO(self.objects[Key])}

    def delete_object(self, Bucket, Key):
        self.objects.pop(Key, None)


@pytest.fixture
def storage(monkeypatch, tmp_path):
    for name in file_storage.SETTINGS:
        monkeypatch.setenv(name, "test")
    fake = FakeStorage()
    monkeypatch.setattr(file_storage, "_client", fake)
    monkeypatch.setattr(file_storage, "disk_cache", file_storage.DiskCache(tmp_path / "files"))
    return fake


@pytest.fixture
def site(actors, storage):
    client, db, accounts = actors

    def call(who, method, path, expect=200, **kw):
        response = client.request(method, path, headers=accounts[who]["headers"], **kw)
        assert response.status_code == expect, response.text
        return response
    call.db, call.accounts, call.storage = db, accounts, storage
    return call


def upload(site, who="teacher", name="notes.pdf", content=PDF, expect=201):
    return site(who, "POST", "/core/courses/files", expect, files={"file": (name, content, "x/y")}).json()


def payload(**values):
    return {"kind": "material", "title": "Inequalities", "subject": "Mathematics",
            "published_at": (datetime.utcnow() - timedelta(minutes=5)).isoformat(), **values}


def publish(site, who="teacher", **values):
    return site(who, "POST", "/core/courses/admin/items", json=payload(**values)).json()["id"]


def mine(site, who, item):
    return next((row for row in site(who, "GET", "/core/courses/items").json() if row["id"] == item), None)


def test_a_material_can_be_only_a_file(site):
    upload(site, "student", expect=403)
    file = upload(site)
    assert (file["name"], file["type"], file["size"]) == ("notes.pdf", "application/pdf", len(PDF))
    path = f"/core/courses/files/{file['id']}"
    site("student", "GET", path, 404)
    site("other", "POST", "/core/courses/admin/items", 422, json=payload(file_ids=[file["id"]]))
    site("teacher", "POST", "/core/courses/admin/items", 422, json=payload())
    item = publish(site, topic="  Cauchy   Schwarz ", file_ids=[file["id"]])
    row = mine(site, "student", item)
    assert row["topic"] == "Cauchy Schwarz" and row["files"] == [file]
    answer = site("student", "GET", path)
    assert answer.content == PDF
    assert answer.headers["content-disposition"].startswith("attachment")
    assert answer.headers["x-content-type-options"] == "nosniff"
    site("teacher", "POST", "/core/courses/admin/items", 422, json=payload(file_ids=[file["id"]]))


def test_only_known_file_types_are_accepted(site, monkeypatch):
    upload(site, name="page.html", content=b"<script>", expect=415)
    upload(site, name="fake.pdf", content=b"<script>", expect=415)
    upload(site, name="fake.docx", content=b"PK\x03\x04", expect=415)
    document = BytesIO()
    with ZipFile(document, "w") as archive:
        archive.writestr("word/document.xml", "<w/>")
    upload(site, name="exercise.docx", content=document.getvalue())
    upload(site, name="exercise.xlsx", content=document.getvalue(), expect=415)
    monkeypatch.setattr("course_files.MAX_FILE_SIZE", 10)
    upload(site, expect=413)


def test_class_files_stay_in_the_class(site):
    room = site("teacher", "POST", "/learning/classrooms", 201, json=ROOM).json()["id"]
    file = upload(site)
    publish(site, classroom_id=room, file_ids=[file["id"]])
    site("student", "GET", f"/core/courses/files/{file['id']}", 404)
    site("other", "GET", f"/core/courses/files/{file['id']}", 404)
    future = upload(site)
    publish(site, file_ids=[future["id"]], published_at=(datetime.utcnow() + timedelta(days=1)).isoformat())
    site("student", "GET", f"/core/courses/files/{future['id']}", 404)


def test_test_files_open_only_while_the_timer_runs(site):
    file = upload(site)
    item = publish(site, kind="test", duration_minutes=30, file_ids=[file["id"]])
    path = f"/core/courses/files/{file['id']}"
    assert mine(site, "student", item)["files"] == []
    assert mine(site, "teacher", item)["files"] == [file]
    site("student", "GET", path, 404)
    assert site("student", "POST", f"/core/courses/items/{item}/start").json()["files"] == [file]
    site("student", "GET", path)
    attempt = site.db.query(CourseAttempt).filter_by(item_id=item).one()
    attempt.started_at = datetime.utcnow() - timedelta(minutes=31)
    site.db.commit()
    site("student", "GET", path, 404)
    assert site("student", "POST", f"/core/courses/items/{item}/start").json()["files"] == []


def test_the_author_edits_and_deletes(site):
    first, second = upload(site), upload(site, name="more.pdf")
    item = publish(site, file_ids=[first["id"]])
    path = f"/core/courses/admin/items/{item}"
    change = payload(title="Better title", file_ids=[second["id"]], topic="Algebra")
    site("other", "PUT", path, 404, json=change)
    site("student", "PUT", path, 403, json=change)
    site("other", "DELETE", path, 404)
    site("teacher", "PUT", path, json=change)
    row = mine(site, "student", item)
    assert (row["title"], row["topic"], [f["id"] for f in row["files"]]) == ("Better title", "Algebra", [second["id"]])
    assert len(site.storage.objects) == 1
    managed = site("teacher", "GET", "/core/courses/admin/items").json()[0]
    assert managed["forum_id"] is None and managed["can_edit"] and managed["attempts"] == 0 and managed["files"] == [second]
    assert site("admin", "DELETE", path).json()["results_kept"] is False
    assert not site.storage.objects and mine(site, "student", item) is None
    assert site.db.query(CourseItem).filter_by(id=item).count() == 0


def test_deleting_answered_work_keeps_the_results(site):
    item = publish(site, kind="homework", body="Prove it")
    base = f"/core/courses/items/{item}"
    site("student", "POST", base+"/submit", 422, json={"answers":"Proof"})
    for name in ("proof.txt", "proof.docx"):
        site("student", "POST", base+"/document", 415, files={"file":(name, PDF)})
    files = {"file":("proof.pdf", PDF)}
    attempt = site("student", "POST", base+"/document", files=files).json()["id"]
    site("student", "POST", base+"/document", 409, files=files)
    url = f"/core/courses/submissions/{attempt}/document"
    for who in ("student", "teacher", "admin"):
        assert site(who, "GET", url).content == PDF
    site("stranger", "GET", url, 403)
    site("other", "GET", url, 404)
    docs = mine(site,"student",item)["my_attempt"]["files"]
    assert docs[0]["name"] == "proof.pdf" and "uuid" not in docs[0]
    row, = site("teacher","GET",f"/experience/teacher/courses/{item}/submissions").json()
    assert row["files"] == docs and not row["answers"]
    path = f"/core/courses/admin/items/{item}"
    site("teacher", "PUT", path, 409, json=payload(kind="material", body="Prove it"))
    site("teacher", "PUT", path, json=payload(kind="homework", body="Prove it well"))
    assert site("teacher", "DELETE", path).json()["results_kept"] is True
    assert mine(site, "student", item) is None
    assert site("teacher", "GET", "/core/courses/admin/items").json() == []
    assert len(site("teacher", "GET", f"/experience/teacher/courses/{item}/submissions").json()) == 1
    site("stranger", "POST", f"/core/courses/items/{item}/submit", 404, json={"answers": "Late"})


def test_files_that_were_never_used_are_removed(site):
    old, dropped = upload(site), upload(site)
    site("other", "DELETE", f"/core/courses/files/{dropped['id']}")
    assert len(site.storage.objects) == 2
    site("teacher", "DELETE", f"/core/courses/files/{dropped['id']}")
    site.db.query(CourseFile).filter_by(id=old["id"]).update({"created_at": datetime.utcnow() - timedelta(days=2)})
    site.db.commit()
    upload(site)
    assert len(site.storage.objects) == 1
    assert site.db.query(CourseFile).filter_by(uploaded_by=site.accounts["teacher"]["id"]).count() == 1


def book(pages):
    from reportlab.pdfgen.canvas import Canvas
    output = BytesIO()
    canvas = Canvas(output)
    for number in range(pages):
        canvas.drawString(50, 500, f"Page {number}")
        canvas.showPage()
    canvas.save()
    return output.getvalue()


def test_books_are_kept_in_file_storage(site):
    data = {"metadata": json.dumps({"title": "Algebra", "subject": "Math", "level": "Intermediate", "kind": "book",
                                    "discipline": "Algebra"})}
    send = lambda method, path, pages, expect: site("admin", method, "/core/library/admin/" + path, expect, data=data,
                                                    files={"file": ("a.pdf", book(pages), "application/pdf")}).json()
    doc = send("POST", "upload", 3, 201)
    row = site.db.query(LibraryFile).filter_by(document_id=doc["id"]).one()
    assert row.content is None and list(site.storage.objects) == [row.object_key]
    for page in (1, 2, 3):
        site("student", "GET", f"/core/library/{doc['id']}/pages/{page}")
    assert site.storage.reads == 1  # Turning pages reads the temporary copy.
    old_key = row.object_key
    assert send("PUT", str(doc["id"]), 1, 200)["page_count"] == 1
    assert len(site.storage.objects) == 1 and old_key not in site.storage.objects
    site("student", "GET", f"/core/library/{doc['id']}/pages/1")


def test_limits_follow_the_storage(site, monkeypatch):
    limits = site("teacher", "GET", "/core/courses/files/limits").json()
    assert limits["enabled"] and limits["book_bytes"] == 50 * 1024 * 1024
    monkeypatch.delenv("S3_PRIVATE_BUCKET")
    limits = site("teacher", "GET", "/core/courses/files/limits").json()
    assert not limits["enabled"] and limits["book_bytes"] == 25 * 1024 * 1024
    upload(site, expect=503)


def test_storage_failures_leave_nothing_behind(site, monkeypatch):
    from botocore.exceptions import EndpointConnectionError
    def fail(**_):
        raise EndpointConnectionError(endpoint_url="https://storage.example")
    monkeypatch.setattr(site.storage, "put_object", fail)
    upload(site, expect=503)
    assert site.db.query(CourseFile).filter_by(uploaded_by=site.accounts["teacher"]["id"]).count() == 0


def test_a_refused_book_upload_does_not_create_or_replace_a_document(site, monkeypatch, caplog):
    from botocore.exceptions import ClientError
    from models import LibraryDocument

    data = {"metadata": json.dumps({"title": "Storage regression", "subject": "Math", "level": "Beginner",
                                    "kind": "book", "discipline": "Algebra"})}

    def send(method, path, expected):
        return site("admin", method, "/core/library/admin/" + path, expected, data=data,
                    files={"file": ("a.pdf", book(1), "application/pdf")}).json()

    saved = send("POST", "upload", 201)
    old_key = site.db.query(LibraryFile).filter_by(document_id=saved["id"]).one().object_key
    before = site.db.query(LibraryDocument).count()

    def refuse(**_):
        raise ClientError({"Error": {"Code": "AccessDenied", "Message": "sensitive-provider-detail"},
                           "ResponseMetadata": {"HTTPStatusCode": 403}}, "PutObject")

    monkeypatch.setattr(site.storage, "put_object", refuse)
    response = send("POST", "upload", 503)
    assert "autorizoi" in response["detail"]
    assert "sensitive-provider-detail" not in response["detail"]
    send("PUT", str(saved["id"]), 503)
    site.db.expire_all()
    assert site.db.query(LibraryDocument).count() == before
    assert site.db.query(LibraryFile).filter_by(document_id=saved["id"]).one().object_key == old_key
    assert list(site.storage.objects) == [old_key]
    assert "reason=authorization" in caplog.text
    assert "sensitive-provider-detail" not in caplog.text


def test_temporary_copies_are_bounded(storage, tmp_path):
    cache = file_storage.DiskCache(tmp_path / "small", max_bytes=10)
    for key in ("a", "b", "c"):
        storage.objects[key] = b"12345"
        assert cache.read(key) == b"12345"
    assert sum(entry.stat().st_size for entry in (tmp_path / "small").iterdir()) == 10

def test_separate_documents_for_lesson_and_homework(site):
    notes = upload(site)
    exercises = upload(site, name="exercises.pdf")
    data = payload(file_ids=[notes["id"]], homework_file_ids=[exercises["id"]],
                   due_at=(datetime.utcnow()+timedelta(days=1)).isoformat())
    path = "/core/courses/admin/items"
    for invalid in ([notes["id"]], [upload(site, "other")["id"]]):
        site("teacher", "POST", path, 422, json={**data, "homework_file_ids": invalid})
        assert site.db.get(CourseFile, notes["id"]).item_id is None
    result = site("teacher", "POST", path, json=data).json()
    material = mine(site, "student", result["id"])
    task = mine(site, "student", result["homework_id"])
    assert material["files"] == [notes] and material["due_at"] is None
    assert task["files"] == [exercises] and task["kind"] == "homework"
    assert not task["body"] and task["due_at"]
    assert site("student", "GET", f"/core/courses/files/{exercises['id']}").content == PDF
