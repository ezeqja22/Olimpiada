"""Pictures on weekly problems and solutions, and the photos or PDFs that students send as answers."""
from datetime import datetime
from pathlib import PurePosixPath
from typing import Annotated, List, Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import event
from sqlalchemy.orm import Session

import file_storage
from auth.dependencies import authenticate_token, get_verified_user
from database import get_db
from models import User, WeeklyChallenge, WeeklyFile, WeeklySubmission
from phase1_service import is_staff, require_staff
from phase2_service import add_weekly_submission, require_open_week, weekly_status

router = APIRouter(prefix="/core/weekly", tags=["weekly files"])
optional_login = HTTPBearer(auto_error=False)
MAX_FILE_SIZE = 10 * 1024 * 1024
MAX_FILES = 5
# Each type is recognised by its content; the name alone proves nothing.
PICTURES = {"image/png": b"\x89PNG\r\n\x1a\n", "image/jpeg": b"\xff\xd8\xff", "image/webp": b"RIFF"}
SUFFIXES = {"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "application/pdf": ".pdf"}


def file_type(content):
    for kind, mark in PICTURES.items():
        if content.startswith(mark) and (mark != b"RIFF" or content[8:12] == b"WEBP"):
            return kind
    return "application/pdf" if content.startswith(b"%PDF-") else None


def read_upload(file, pictures_only):
    content = file.file.read(MAX_FILE_SIZE + 1)
    name = " ".join((file.filename or "").replace("\\", "/").rsplit("/", 1)[-1].split()) or "skedar"
    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(413, f"{name[:80]} është mbi {MAX_FILE_SIZE // (1024 * 1024)} MB.")
    kind = file_type(content)
    if kind is None or (pictures_only and kind not in PICTURES):
        raise HTTPException(415, f"{name[:80]}: pranohen vetëm foto JPG, PNG, WebP{'' if pictures_only else ' ose PDF'}.")
    # The name keeps the ending of what the file really is.
    return PurePosixPath(name).stem[:150] + SUFFIXES[kind], kind, content


def store(uploads):
    """Put every file into the storage, or none of them."""
    keys = []
    try:
        for _, kind, content in uploads:
            keys.append(file_storage.put("weekly", content, kind))
    except file_storage.StorageError as exc:
        discard(keys)
        raise HTTPException(503, "Skedari nuk u ruajt. " + file_storage.upload_advice(exc)) from exc
    return keys


def discard(keys):
    for key in keys:
        file_storage.delete(key)


def require_storage():
    if not file_storage.is_configured():
        raise HTTPException(503, "Ngarkimi i skedarëve nuk është aktiv.")


def delete_weekly_files(rows, db):
    """Delete these files, and their content once the caller's commit succeeds."""
    keys = [row.object_key for row in rows]
    for row in rows:
        db.delete(row)
    if keys:
        event.listen(db, "after_commit", lambda session: discard(keys), once=True)


def serialize(row):
    return {"id": row.id, "name": row.filename, "type": row.content_type, "size": row.size}


def weekly_pictures(db, challenge_id, purpose):
    return [serialize(row) for row in db.query(WeeklyFile).filter_by(
        challenge_id=challenge_id, purpose=purpose).order_by(WeeklyFile.id)]


def group_files(rows, key):
    found = {}
    for row in rows:
        found.setdefault(key(row), []).append(serialize(row))
    return found


@router.post("/admin/{challenge_id}/pictures", status_code=201)
def add_picture(challenge_id: int, purpose: Annotated[Literal["problem", "solution"], Form()],
                file: Annotated[UploadFile, File()], user: User = Depends(get_verified_user),
                db: Session = Depends(get_db)):
    from learning import throttle
    require_staff(user)
    require_storage()
    user_id = user.id
    throttle(db, user, "weekly_picture", 60, 3600)
    upload = read_upload(file, pictures_only=True)
    if not db.get(WeeklyChallenge, challenge_id):
        raise HTTPException(404, "Java nuk u gjet.")
    db.rollback()  # Return the connection before the slow upload.
    keys = store([upload])
    try:
        # The lock keeps the count right, and the week in place, until the picture is saved.
        if not db.query(WeeklyChallenge.id).filter_by(id=challenge_id).with_for_update().first():
            raise HTTPException(404, "Java nuk u gjet.")
        if db.query(WeeklyFile).filter_by(challenge_id=challenge_id, purpose=purpose).count() >= MAX_FILES:
            raise HTTPException(409, f"Lejohen deri në {MAX_FILES} figura.")
        name, kind, content = upload
        row = WeeklyFile(challenge_id=challenge_id, purpose=purpose, uploaded_by=user_id, filename=name,
                         content_type=kind, size=len(content), object_key=keys[0])
        db.add(row)
        db.commit()
    except Exception:
        db.rollback()
        discard(keys)
        raise
    return serialize(row)


@router.delete("/admin/pictures/{file_id}")
def remove_picture(file_id: int, user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    require_staff(user)
    row = db.query(WeeklyFile).filter(WeeklyFile.id == file_id, WeeklyFile.purpose != "answer").first()
    if not row:
        raise HTTPException(404, "Figura nuk u gjet.")
    delete_weekly_files([row], db)
    db.commit()
    return {"removed": file_id}


@router.post("/{challenge_id}/submit-with-files")
def submit_with_files(challenge_id: int, files: Annotated[List[UploadFile], File()],
                      answer: Annotated[str, Form(max_length=20000)] = "",
                      user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    """An answer as photos or PDFs, with or without text. It is saved whole or not at all."""
    from learning import throttle
    require_storage()
    arrived, user_id = datetime.utcnow(), user.id
    if len(files) > MAX_FILES:
        raise HTTPException(422, f"Lejohen deri në {MAX_FILES} skedarë.")
    throttle(db, user, "weekly_answer", 20, 3600)
    require_open_week(challenge_id, user_id, db, arrived)
    db.rollback()  # Return the connection before the slow upload.
    uploads = [read_upload(file, pictures_only=False) for file in files]
    keys = store(uploads)
    try:
        # Judged by when the answer arrived, so a slow upload at the deadline is not lost.
        submission = add_weekly_submission(challenge_id, user_id, answer.strip(), db, arrived)
        for (name, kind, content), key in zip(uploads, keys):
            db.add(WeeklyFile(challenge_id=challenge_id, submission_id=submission.id, purpose="answer",
                              uploaded_by=user_id, filename=name, content_type=kind, size=len(content), object_key=key))
        db.commit()
    except Exception:
        db.rollback()
        discard(keys)
        raise
    return {"id": submission.id, "status": "pending"}


def is_public(row, db):
    """Pictures appear together with the text they belong to."""
    if row.purpose == "answer":
        return False
    status = weekly_status(db.get(WeeklyChallenge, row.challenge_id), datetime.utcnow())
    return status != "scheduled" if row.purpose == "problem" else status == "published"


@router.get("/files/{file_id}")
def read_file(file_id: int, login: HTTPAuthorizationCredentials | None = Depends(optional_login),
              db: Session = Depends(get_db)):
    row = db.get(WeeklyFile, file_id)
    public = row is not None and is_public(row, db)
    if row is not None and not public:
        user = authenticate_token(login.credentials, db) if login else None
        owner = user is not None and row.purpose == "answer" and row.uploaded_by == user.id
        if not user or not (is_staff(user) or owner):
            row = None
    if row is None:
        raise HTTPException(404, "Skedari nuk u gjet.")
    key, name, kind = row.object_key, row.filename, row.content_type
    db.rollback()  # Return the connection before the slow download.
    try:
        content = file_storage.disk_cache.read(key)
    except file_storage.StorageError as exc:
        raise HTTPException(503, "Skedari nuk u lexua. Provo përsëri.") from exc
    return Response(content, media_type=kind, headers={
        "Cache-Control": "public, max-age=300" if public else "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": f"{'inline' if public else 'attachment'}; filename*=UTF-8''{quote(name)}"})
