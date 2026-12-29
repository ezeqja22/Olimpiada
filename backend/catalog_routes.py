"""Public olympiad and library catalogues, with staff-managed content."""
from typing import Annotated, Literal
from uuid import uuid4
import file_storage
from library_limits import cache, pdf_work, pdf_rate, pdf_slot, book_click_allowed
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from fastapi.responses import JSONResponse
from pypdf.errors import PdfReadError
from pydantic import BaseModel, Field, StringConstraints, field_validator
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from auth.dependencies import get_verified_user
from database import get_db
from library_documents import MAX_PAGES, book_limit, page_count, render_page, watermarked_pdf
from models import LibraryDocument, LibraryFile, OlympiadGuide, User
from olympiad_preparation import preparation_summary, preparation_set
from phase1_service import require_feature, require_staff

router = APIRouter()
Kind = Literal["book", "magazine", "booklet", "training"]
PRIVATE = {"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"}
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=250)]


class EditorialForm(BaseModel):
    roadmap: list[tuple[str, str, str]] = Field(default_factory=list, max_length=10)
    organizers: list[tuple[str, str]] = Field(default_factory=list, max_length=10)
    fact: str = Field(default="", max_length=1500)
    fact_url: str = Field(default="", max_length=500)
    photo_url: str = Field(default="", max_length=500)
    photo_credit: str = Field(default="", max_length=500)

    @field_validator("fact_url", "photo_url")
    @classmethod
    def valid_link(cls, value):
        if value:
            u = urlsplit(value)
            if u.scheme != "https" or not u.hostname or u.username or u.password:
                raise ValueError("Use HTTPS links.")
        return value

    @field_validator("roadmap", "organizers")
    @classmethod
    def validate_rows(cls, rows, info):
        for row in rows:
            if any(not s.strip() or len(s)>500 for s in row):
                raise ValueError("Complete all row fields.")
            if info.field_name == "organizers":
                cls.valid_link(row[1])
        return rows


class GuideForm(BaseModel):
    slug: str = Field(min_length=2, max_length=100, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    name: ShortText
    acronym: str = Field(min_length=2, max_length=30)
    subject: str = Field(min_length=2, max_length=80)
    scope: Literal["national", "regional", "international"]
    audience: str = Field(min_length=2, max_length=180)
    importance: str = Field(min_length=12, max_length=2500)
    history: str = Field(min_length=12, max_length=2500)
    steps: list[ShortText] = Field(min_length=1, max_length=10)
    source_url: str = Field(max_length=500)
    local_url: str | None = Field(default=None, max_length=500)
    published: bool = False
    editorial: EditorialForm | None = None

    @field_validator("source_url", "local_url")
    @classmethod
    def safe_url(cls, value):
        if value is not None:
            url = urlsplit(value)
            if url.scheme != "https" or not url.hostname or url.username or url.password:
                raise ValueError("Përdor një adresë HTTPS.")
        return value


class LibraryForm(BaseModel):
    title: ShortText
    kind: Kind
    subject: ShortText = Field(max_length=100)
    discipline: ShortText = Field(max_length=100)
    level: str = Field(default="", max_length=30, validate_default=True)
    author: str = Field(default="", max_length=250)
    description: str = Field(default="", max_length=3000)
    visible: bool = True
    language: Literal["", "sq", "en", "other"] = ""
    source_url: str | None = Field(default=None, max_length=1000)

    @field_validator("source_url", mode="before")
    @classmethod
    def validate_source_url(cls, value):
        if value is None or (isinstance(value, str) and not value.strip()):
            return None
        if not isinstance(value, str) or any(c.isspace() or c == "\\" for c in value.strip()):
            raise ValueError("Use an HTTPS publisher link.")
        value = value.strip()
        url = urlsplit(value)
        if url.scheme != "https" or not url.hostname or url.username or url.password:
            raise ValueError("Use an HTTPS publisher link.")
        return value

    @field_validator("level")
    @classmethod
    def validate_book_level(cls, value, info):
        if info.data.get("kind") != "book":
            return ""
        canonical = {"beginner": "Beginner", "intermediate": "Intermediate", "advance": "Advance", "advanced": "Advance"}
        level = canonical.get(value.strip().lower())
        if level is None:
            raise ValueError("Choose Beginner, Intermediate or Advance for books.")
        return level


def guide_payload(row):
    return {"id": row.id, **{field: getattr(row, field) for field in GuideForm.model_fields}}


@router.get("/public/olympiads")
def public_guides(db: Session = Depends(get_db)):
    return [{**guide_payload(row), "preparation": preparation_summary(row.slug)}
            for row in db.query(OlympiadGuide).filter_by(published=True)
            .order_by(OlympiadGuide.subject, OlympiadGuide.name).all()]


@router.get("/core/olympiads/{slug}/practice")
def olympiad_practice(slug: str, response: Response, user: User = Depends(get_verified_user),
                      db: Session = Depends(get_db)):
    item = preparation_set(slug)
    if item is None or not db.query(OlympiadGuide).filter_by(slug=slug, published=True).first():
        raise HTTPException(404, "Materiali përgatitor nuk u gjet.")
    response.headers.update(PRIVATE)
    return item


@router.get("/core/olympiads/admin")
def list_guides(user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    require_staff(user)
    return [guide_payload(row) for row in db.query(OlympiadGuide).order_by(OlympiadGuide.name).all()]


@router.post("/core/olympiads/admin", status_code=201)
def create_guide(data: GuideForm, user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    require_staff(user)
    return save_guide(data, db)


@router.put("/core/olympiads/admin/{guide_id}")
def update_guide(guide_id: int, data: GuideForm, user: User = Depends(get_verified_user),
                 db: Session = Depends(get_db)):
    require_staff(user)
    return save_guide(data, db, guide_id)


def save_guide(data, db, guide_id=None):
    existing = db.query(OlympiadGuide).filter_by(slug=data.slug).first()
    if existing and existing.id != guide_id:
        raise HTTPException(409, "Ky identifikues përdoret nga një olimpiadë tjetër.")
    guide = db.get(OlympiadGuide, guide_id) if guide_id is not None else OlympiadGuide()
    if guide is None:
        raise HTTPException(404, "Olimpiada nuk u gjet.")
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(guide, field, value)
    db.add(guide)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Ky identifikues përdoret nga një olimpiadë tjetër.")
    return guide_payload(guide)


def library_payload(doc, has_file, include_source=False):
    return {"id": doc.id, "title": doc.title, "subject": doc.subject, "discipline": doc.discipline,
            "level": doc.level if doc.kind == "book" else "", "kind": doc.kind, "author": doc.author, "description": doc.description,
            "page_count": doc.page_count, "available": bool(has_file or doc.source_url), "has_file": has_file,
            "is_external": bool(doc.source_url and not has_file), "source_url": doc.source_url if include_source else None,
            "language": doc.language, "visible": doc.visible,
            "student_click_count": doc.student_click_count if doc.kind == "book" else 0}


def list_documents(db, visible_only=False):
    query = db.query(LibraryDocument, LibraryFile.document_id).outerjoin(LibraryFile)
    if visible_only:
        query = query.filter(LibraryDocument.visible.is_(True), or_(LibraryFile.document_id.is_not(None), LibraryDocument.source_url.is_not(None)))
    return [library_payload(doc, file_id is not None, include_source=not visible_only) for doc, file_id in
            query.order_by(LibraryDocument.created_at.desc(), LibraryDocument.id.desc()).all()]


@router.get("/public/library")
@router.get("/core/library/catalog")
def library_catalog(db: Session = Depends(get_db)):
    return list_documents(db, visible_only=True)


@router.get("/core/library/admin")
def admin_library(user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    require_staff(user)
    return list_documents(db)


@router.post("/core/library/{document_id}/click", status_code=204, response_class=Response)
def record_book_click(document_id: int, user: User = Depends(get_verified_user),
                      db: Session = Depends(get_db)):
    """Count authenticated learner opens, not staff, guests or PDF page requests."""
    require_feature(user, "material")
    if user.role not in {"user", "student"} or user.is_superuser:
        return Response(status_code=204)
    pdf_rate(user.id, "book-click")
    eligible = db.query(LibraryDocument).filter(
        LibraryDocument.id == document_id, LibraryDocument.kind == "book",
        LibraryDocument.visible.is_(True),
        or_(LibraryDocument.source_url.is_not(None),
            db.query(LibraryFile.document_id).filter(LibraryFile.document_id == LibraryDocument.id).exists()))
    if not eligible.with_entities(LibraryDocument.id).first():
        raise HTTPException(404, "Book not available")
    if book_click_allowed(user.id, document_id):
        # Atomic increment prevents lost updates across concurrent workers.
        eligible.update({LibraryDocument.student_click_count: LibraryDocument.student_click_count + 1},
                        synchronize_session=False)
        db.commit()
    return Response(status_code=204)


def read_pdf(file):
    limit = book_limit()
    data = file.file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(413, f"PDF-ja nuk mund të kalojë {limit // (1024 * 1024)} MB.")
    if not data.startswith(b"%PDF-"):
        raise HTTPException(422, "Ngarko një skedar PDF.")
    try:
        count = page_count(data)
    except (PdfReadError, ValueError, RuntimeError) as exc:
        raise HTTPException(422, "PDF-ja është dëmtuar ose e mbrojtur.") from exc
    if not 1 <= count <= MAX_PAGES:
        raise HTTPException(422, "PDF-ja duhet të ketë nga 1 deri në 1500 faqe.")
    return data, count


@router.post("/core/library/admin/upload", status_code=201)
def upload_document(metadata: Annotated[str, Form()], file: Annotated[UploadFile | None, File()] = None,
                    user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    require_staff(user)
    return save_document(metadata, file, user, db)


@router.put("/core/library/admin/{document_id}")
def update_document(document_id: int, metadata: Annotated[str, Form()],
                    file: Annotated[UploadFile | None, File()] = None,
                    user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    require_staff(user)
    return save_document(metadata, file, user, db, document_id)


def save_document(metadata, file, user, db, document_id=None):
    try:
        data = LibraryForm.model_validate_json(metadata)
    except ValueError as exc:
        raise HTTPException(422, "Plotëso titullin, lëndën dhe disiplinën. Për librat zgjidh Beginner, Intermediate ose Advance. Lidhja e burimit duhet të jetë HTTPS.") from exc
    if document_id is None and file is None and not data.source_url:
        raise HTTPException(422, "Ngarko PDF-në ose vendos lidhjen e botuesit.")
    if file and data.source_url:
        raise HTTPException(422, "Zgjidh një PDF ose një burim online, jo të dyja.")
    user_id = user.id
    validated_file = stored_key = None
    if file:
        db.rollback()
        with pdf_work(user_id, "upload"):
            validated_file = read_pdf(file)
            if file_storage.is_configured():
                try:
                    stored_key = file_storage.put("library", validated_file[0], "application/pdf")
                except file_storage.StorageError as exc:
                    raise HTTPException(503, "PDF-ja nuk u ruajt. " + file_storage.upload_advice(exc)) from exc
    try:
        return write_document(data, validated_file, stored_key, user_id, db, document_id)
    except Exception:
        db.rollback()
        if stored_key:
            file_storage.delete(stored_key)
        raise


def write_document(data, validated_file, stored_key, user_id, db, document_id):
    doc = (db.query(LibraryDocument).filter_by(id=document_id).with_for_update().first()
           if document_id is not None
           else LibraryDocument(category=data.kind, storage_key="database", uploaded_by=user_id))
    if not doc:
        raise HTTPException(404, "Dokumenti nuk u gjet.")
    old_file = doc.id is not None and db.query(LibraryFile.object_key).filter_by(document_id=doc.id).first()
    if old_file and data.source_url:
        raise HTTPException(422, "Një dokument me PDF nuk mund të ndryshohet në burim të jashtëm.")
    if not old_file and not validated_file and not data.source_url:
        raise HTTPException(422, "Ngarko PDF-në ose vendos lidhjen e botuesit.")
    replaced_key = old_file.object_key if old_file and validated_file else None
    if doc.kind != data.kind and data.kind != "book":
        doc.student_click_count = 0
    doc.category = data.kind
    for field, value in data.model_dump().items():
        setattr(doc, field, value)
    if data.source_url:
        doc.storage_key = "external-source"
        if doc.page_count is None:
            doc.page_count = 0
    if validated_file:
        if doc.uploaded_by is None:
            doc.uploaded_by = user_id
        content, doc.page_count = validated_file
        doc.storage_key = stored_key or "database"
        db.add(doc)
        db.flush()
        saved = {"content": None if stored_key else content, "object_key": stored_key, "version": str(uuid4())}
        if old_file:
            db.query(LibraryFile).filter_by(document_id=doc.id).update(saved)
        else:
            db.add(LibraryFile(document_id=doc.id, **saved))
    db.add(doc)
    db.commit()
    if replaced_key:
        file_storage.delete(replaced_key)
    return library_payload(doc, bool(old_file or validated_file), include_source=True)


@router.get("/core/library/{document_id}/source")
def external_source(document_id: int, user: User = Depends(get_verified_user),
                    db: Session = Depends(get_db)):
    """Return the linked resource only after the same learner-access check as PDFs."""
    require_feature(user, "material")
    row = db.query(LibraryDocument.source_url).filter(
        LibraryDocument.id == document_id, LibraryDocument.visible.is_(True),
        LibraryDocument.source_url.is_not(None),
        ~db.query(LibraryFile.document_id).filter(LibraryFile.document_id == LibraryDocument.id).exists()).first()
    if row is None:
        raise HTTPException(404, "Linked resource not available")
    return JSONResponse({"url": row.source_url}, headers=PRIVATE)


def readable_document(document_id, user, db):
    require_feature(user, "material")
    row = db.query(LibraryDocument.id, LibraryDocument.kind, LibraryDocument.page_count,
                   LibraryFile.version).join(LibraryFile).filter(
        LibraryDocument.id == document_id, LibraryDocument.visible.is_(True)).first()
    if row is None:
        raise HTTPException(404, "Document not available")
    return row


def source_bytes(document_id, version, db):
    key = (document_id, version, "source")
    source = cache.get(key)
    if source is None:
        row = db.query(LibraryFile.content, LibraryFile.object_key).filter_by(
            document_id=document_id, version=version).first()
        if row is None:
            raise HTTPException(409, "Document changed. Please reload.")
        if row.object_key:
            # Kept on disk, so that large books do not push the ready pages out of memory.
            db.rollback()
            try:
                return file_storage.disk_cache.read(row.object_key)
            except file_storage.StorageError as exc:
                raise HTTPException(503, "The document could not be read") from exc
        source = row.content
        cache.put(key, source)
    return source


@router.get("/core/library/{document_id}/pages/{page}")
def document_page(document_id: int, page: int, user: User = Depends(get_verified_user),
                  db: Session = Depends(get_db)):
    pdf_rate(user.id, "page")
    doc = readable_document(document_id, user, db)
    if not 1 <= page <= doc.page_count:
        raise HTTPException(404, "Page not found")
    key = (doc.id, doc.version, page)
    image = cache.get(key)
    if image is None:
        with pdf_slot():
            source = source_bytes(doc.id, doc.version, db)
            db.rollback()  # Return connection before CPU-heavy rendering; no writes here.
            try:
                image = render_page(source, page)
            except (ValueError, RuntimeError, IndexError) as exc:
                raise HTTPException(422, "Page could not be rendered") from exc
            cache.put(key, image)
    return Response(image, media_type="image/jpeg", headers=PRIVATE)


@router.get("/core/library/{document_id}/download")
def download_training(document_id: int, user: User = Depends(get_verified_user),
                      db: Session = Depends(get_db)):
    user_id = user.id
    with pdf_work(user_id, "download"):
        doc = readable_document(document_id, user, db)
        if doc.kind != "training":
            raise HTTPException(403, "This document is read online only")
        source = source_bytes(doc.id, doc.version, db)
        db.rollback()
        try:
            content = watermarked_pdf(source, user_id)
        except (PdfReadError, ValueError, RuntimeError, OSError) as exc:
            raise HTTPException(422, "PDF could not be processed") from exc
        return Response(content, media_type="application/pdf", headers={
            **PRIVATE, "Content-Disposition": f'attachment; filename="olimpiada-material-{doc.id}.pdf"'
        })
