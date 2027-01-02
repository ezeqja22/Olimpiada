"""Files that teachers attach to materials, homework and tests."""
from datetime import datetime, timedelta
from io import BytesIO
import json
from uuid import UUID
from pathlib import PurePosixPath
from typing import Annotated
from urllib.parse import quote
from zipfile import BadZipFile, ZipFile

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile
from sqlalchemy.orm import Session

import file_storage
from auth.dependencies import get_verified_user
from database import get_db
from library_documents import book_limit
from models import CourseAttempt, CourseFile, CourseItem, User

router = APIRouter(prefix="/core/courses", tags=["course files"])
MAX_FILE_SIZE = 25 * 1024 * 1024
MAX_FILES = 10
UNUSED_AFTER = timedelta(days=1)
OFFICE = "application/vnd.openxmlformats-officedocument."
# Each type is recognised by its content; the name alone proves nothing.
TYPES = {
    ".pdf": ("application/pdf", b"%PDF-"),
    ".png": ("image/png", b"\x89PNG\r\n\x1a\n"),
    ".jpg": ("image/jpeg", b"\xff\xd8\xff"),
    ".jpeg": ("image/jpeg", b"\xff\xd8\xff"),
    ".webp": ("image/webp", b"RIFF"),
    ".docx": (OFFICE + "wordprocessingml.document", "word/"),
    ".pptx": (OFFICE + "presentationml.presentation", "ppt/"),
    ".xlsx": (OFFICE + "spreadsheetml.sheet", "xl/"),
}


def file_type(name, content):
    kind = TYPES.get(PurePosixPath(name).suffix.lower())
    if kind is None:
        return None
    content_type, mark = kind
    if isinstance(mark, str):
        try:
            with ZipFile(BytesIO(content)) as archive:
                return content_type if any(entry.startswith(mark) for entry in archive.namelist()) else None
        except BadZipFile:
            return None
    if not content.startswith(mark) or (mark == b"RIFF" and content[8:12] != b"WEBP"):
        return None
    return content_type


def serialize_file(row):
    return {"id": row.id, "name": row.filename, "type": row.content_type, "size": row.size}


def files_by_item(db, item_ids):
    found = {}
    for row in db.query(CourseFile).filter(CourseFile.item_id.in_(item_ids)).order_by(CourseFile.id).all():
        found.setdefault(row.item_id, []).append(serialize_file(row))
    return found


def attach_files(db, item, file_ids, user):
    """Make these the files of the item. Returns the stored names to delete after the commit."""
    if len(set(file_ids)) != len(file_ids):
        raise HTTPException(422, "A file is listed twice")
    rows = {row.id: row for row in db.query(CourseFile).filter(CourseFile.id.in_(file_ids)).with_for_update().all()}
    for file_id in file_ids:
        row = rows.get(file_id)
        if row is None or (row.item_id != item.id and (row.item_id is not None or row.uploaded_by != user.id)):
            raise HTTPException(422, "Upload the file again")
        row.item_id = item.id
    removed = db.query(CourseFile).filter(CourseFile.item_id == item.id, CourseFile.id.not_in(file_ids)).all()
    for row in removed:
        db.delete(row)
    return [row.object_key for row in removed]


def remove_unused_files(db):
    """Files that were uploaded but whose material was never saved, or was deleted with its forum."""
    rows = db.query(CourseFile).filter(CourseFile.item_id.is_(None),
                                       CourseFile.created_at < datetime.utcnow() - UNUSED_AFTER).limit(50).all()
    keys = [row.object_key for row in rows]
    for row in rows:
        db.delete(row)
    db.commit()
    for key in keys:
        file_storage.delete(key)


@router.get("/files/limits")
def upload_limits(user: User = Depends(get_verified_user)):
    return {"enabled": file_storage.is_configured(), "file_bytes": MAX_FILE_SIZE, "files": MAX_FILES,
            "book_bytes": book_limit(), "extensions": list(TYPES)}


@router.post("/files", status_code=201)
def upload_file(file: Annotated[UploadFile, File()], user: User = Depends(get_verified_user),
                db: Session = Depends(get_db)):
    from learning import require_teacher, throttle
    require_teacher(user, db)
    if not file_storage.is_configured():
        raise HTTPException(503, "File storage is not available")
    throttle(db, user, "file_upload", 60, 3600)
    user_id = user.id
    content = file.file.read(MAX_FILE_SIZE + 1)
    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(413, "The file is too large")
    name = " ".join((file.filename or "").replace("\\", "/").rsplit("/", 1)[-1].split())
    content_type = file_type(name, content)
    if content_type is None:
        raise HTTPException(415, "Unsupported file type")
    if len(name) > 180:
        suffix = PurePosixPath(name).suffix
        name = name[:180 - len(suffix)] + suffix
    remove_unused_files(db)  # Also returns the connection before the slow upload.
    try:
        key = file_storage.put("courses", content, content_type)
    except file_storage.StorageError as exc:
        raise HTTPException(503, "File storage could not accept the upload. Contact the administrator if the problem persists.") from exc
    row = CourseFile(uploaded_by=user_id, filename=name, content_type=content_type, size=len(content), object_key=key)
    db.add(row)
    try:
        db.commit()
    except Exception:
        db.rollback()
        file_storage.delete(key)
        raise
    return serialize_file(row)


@router.delete("/files/{file_id}")
def discard_file(file_id: int, user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    """Take back a file before the material is saved. Saved materials change their files on save."""
    row = db.query(CourseFile).filter_by(id=file_id, uploaded_by=user.id, item_id=None).first()
    if row:
        key = row.object_key
        db.delete(row)
        db.commit()
        file_storage.delete(key)
    return {"ok": True}


def can_read_file(row, user, db):
    from phase1_service import is_staff
    from phase2_routes import can_access_course, attempt_deadline
    if row.item_id is None:
        return row.uploaded_by == user.id
    item = db.get(CourseItem, row.item_id)
    if not item:
        return False
    if item.classroom_id is not None:
        from learning import can_manage_classroom
        from learning_models import Classroom
        if is_staff(user) or can_manage_classroom(db, db.get(Classroom, item.classroom_id), user):
            return True
    elif item.created_by == user.id or is_staff(user):
        return True
    now = datetime.utcnow()
    if item.archived or now < item.published_at or not can_access_course(item, user, db):
        return False
    if item.kind != "test":
        return True
    # The questions are readable only while the student's own timer runs, as with the written text.
    attempt = db.query(CourseAttempt).filter_by(item_id=item.id, student_id=user.id).first()
    return bool(attempt and not attempt.submitted_at and now < attempt_deadline(item, attempt))


@router.get("/files/{file_id}")
def read_file(file_id: int, user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    from learning import throttle
    throttle(db, user, "file_read", 60)
    row = db.get(CourseFile, file_id)
    if row is None or not can_read_file(row, user, db):
        raise HTTPException(404, "File not found")
    key, name, content_type = row.object_key, row.filename, row.content_type
    db.rollback()  # Return the connection before the slow download.
    try:
        content = file_storage.disk_cache.read(key)
    except file_storage.StorageError as exc:
        raise HTTPException(503, "The file could not be read") from exc
    return Response(content, media_type=content_type, headers={
        "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
        "Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}"})

# Only a server-generated object id is stored with the attempt. The private path
# always comes from the authenticated attempt, never from an answer or upload name.
DOCUMENT_PREFIX = "homework-document:v1:"
DOCUMENT_TYPES = {ext: TYPES[ext][0] for ext in (".pdf", ".docx")}


def homework_document(attempt):
    raw = attempt.answers or ""
    if not raw.startswith(DOCUMENT_PREFIX):
        return None
    try:
        metadata = json.loads(raw[len(DOCUMENT_PREFIX):])
        uid = str(UUID(metadata["uuid"]))
        name = metadata["name"]
        size = metadata["size"]
        if not isinstance(name, str) or not isinstance(size, int) or not 0 < size <= MAX_FILE_SIZE:
            return None
        mime = DOCUMENT_TYPES[PurePosixPath(name).suffix.lower()]
    except (ValueError, TypeError, KeyError, AttributeError, RecursionError):
        return None
    return {"id": attempt.id, "submission": True, "name": name, "size": size, "type": mime}, uid


def submission_files(attempt):
    document = homework_document(attempt)
    return [document[0]] if document else []


def check_homework(db, item_id, user, lock=False):
    from phase2_routes import can_access_course
    from phase1_service import require_feature
    require_feature(user, "material")
    query = db.query(CourseItem).filter_by(id=item_id, kind="homework", archived=False)
    item = (query.with_for_update() if lock else query).first()
    if not item:
        raise HTTPException(404, "Homework not found")
    if not can_access_course(item, user, db):
        raise HTTPException(403, "Not authorized for this classroom")
    now = datetime.utcnow()
    if now < item.published_at or (item.due_at and now > item.due_at):
        raise HTTPException(409, "Assignment is not open")
    if db.query(CourseAttempt.id).filter_by(item_id=item_id, student_id=user.id).first():
        raise HTTPException(409, "Already submitted")
    return now


@router.post("/items/{item_id}/document")
def submit_document(item_id: int, file: Annotated[UploadFile, File()],
                    user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    from learning import throttle
    from sqlalchemy.exc import IntegrityError
    check_homework(db, item_id, user)
    name = " ".join((file.filename or "").replace(chr(92), "/").rsplit("/", 1)[-1].split())
    ext = PurePosixPath(name).suffix.lower()
    if ext not in DOCUMENT_TYPES:
        raise HTTPException(415, "PDF or DOCX required")
    content = file.file.read(MAX_FILE_SIZE + 1)
    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(413, "Maximum size is 25 MB")
    mime = file_type(name, content)
    if mime != DOCUMENT_TYPES[ext]:
        raise HTTPException(415, "Invalid document")
    if ext == ".docx":
        try:
            with ZipFile(BytesIO(content)) as archive:
                archive.getinfo("word/document.xml")
        except (KeyError, BadZipFile):
            raise HTTPException(415, "Invalid DOCX")
    student_id = user.id
    throttle(db, user, "homework_upload", 60, 3600)
    folder = f"homework/{item_id}/{student_id}"
    try:
        key = file_storage.put(folder, content, mime)
    except file_storage.StorageError as exc:
        raise HTTPException(503, "Document storage unavailable") from exc
    try:
        # Re-check membership, deadline and concurrent submissions after the transfer.
        now = check_homework(db, item_id, user, lock=True)
        metadata = {"uuid": key.rsplit("/", 1)[1], "name": name[:180-len(ext)] + ext if len(name)>180 else name,
                    "size": len(content)}
        attempt = CourseAttempt(item_id=item_id, student_id=student_id, started_at=now,
                                submitted_at=now, answers=DOCUMENT_PREFIX + json.dumps(metadata))
        db.add(attempt)
        db.flush()
        result = {"id":attempt.id, "submitted_at":now}
        db.commit()
    except Exception as exc:
        db.rollback()
        file_storage.delete(key)
        if isinstance(exc, IntegrityError):
            raise HTTPException(409, "Already submitted") from exc
        raise
    return result


@router.get("/submissions/{attempt_id}/document")
def download_document(attempt_id: int, user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    from learning import throttle
    from phase3_routes import authorize_course_grading
    from phase2_routes import can_access_course
    throttle(db, user, "file_read", 60)
    attempt = db.get(CourseAttempt, attempt_id)
    item = db.get(CourseItem, attempt.item_id) if attempt else None
    if not item or item.kind != "homework" or not attempt.submitted_at:
        raise HTTPException(404, "Document not found")
    if attempt.student_id == user.id:
        if not can_access_course(item, user, db):
            raise HTTPException(403, "Access denied")
    else:
        authorize_course_grading(user, item, db)
    doc = homework_document(attempt)
    if not doc:
        raise HTTPException(404, "Document not found")
    file, uid = doc
    key = f"homework/{item.id}/{attempt.student_id}/{uid}"
    db.rollback()
    try:
        content = file_storage.disk_cache.read(key)
    except file_storage.StorageError as exc:
        raise HTTPException(503, "Document unavailable") from exc
    return Response(content, media_type=file["type"], headers={
        "Cache-Control":"private, no-store", "X-Content-Type-Options":"nosniff",
        "Content-Disposition":"attachment; filename*=UTF-8" + chr(39)*2 + quote(file["name"], safe="")})
