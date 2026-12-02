"""Academic roles, classrooms, lessons and a shared competition calendar."""
from datetime import date, datetime, timezone
from typing import Literal, Optional
from uuid import uuid4
from urllib.parse import urlparse
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy.orm import Session
from database import get_db
from models import User, TeacherApplication
from auth.dependencies import get_verified_user

router = APIRouter(prefix="/learning", tags=["learning"])

from learning_models import Classroom, Enrollment, Lesson, CalendarEvent

def safe_url(value):
    if value:
        parsed = urlparse(value)
        if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
            raise ValueError("Only HTTPS links are allowed")
    return value

class ClassroomInput(BaseModel):
    title: str = Field(min_length=1, max_length=150)
    subject: str = Field(min_length=1, max_length=80)
    level: str = Field(min_length=1, max_length=80)
    description: str = Field(default="", max_length=8000)

class EnrollmentInput(BaseModel):
    username: str = Field(min_length=1, max_length=150)

class LessonInput(BaseModel):
    title: str = Field(min_length=1, max_length=150)
    starts_at: datetime
    ends_at: datetime
    objectives: str = Field(default="", max_length=12000)
    notes: str = Field(default="", max_length=30000)
    resource_url: str = Field(default="", max_length=1500)
    meeting_url: str = Field(default="", max_length=1500)
    published: bool = False

    @field_validator("resource_url", "meeting_url")
    @classmethod
    def validate_url(cls, value):
        return safe_url(value)

    @model_validator(mode="after")
    def validate_dates(self):
        if self.starts_at.utcoffset() is None or self.ends_at.utcoffset() is None:
            raise ValueError("Lesson times must include a timezone")
        if self.ends_at <= self.starts_at:
            raise ValueError("End must follow start")
        return self

class EventInput(BaseModel):
    title: str = Field(min_length=1, max_length=150)
    start_date: date
    end_date: date
    location: str = Field(default="", max_length=150)
    source_url: str = Field(min_length=1, max_length=1500)
    status: Literal["confirmed", "tentative"] = "confirmed"

    @field_validator("source_url")
    @classmethod
    def validate_url(cls, value):
        return safe_url(value)

    @model_validator(mode="after")
    def validate_dates(self):
        if self.end_date < self.start_date:
            raise ValueError("End must not precede start")
        return self

DEFAULT_EVENTS = [
    dict(id="okm-2026-ii", title="OKM · Faza II", start_date="2026-12-05", end_date="2026-12-05", location="Shqipëri", source_url="https://www.ama.org.al/events/", status="confirmed"),
    dict(id="okm-2027-iii", title="OKM · Faza III", start_date="2027-02-20", end_date="2027-02-20", location="Tiranë", source_url="https://www.ama.org.al/events/", status="confirmed"),
    dict(id="egmo-2027", title="EGMO 2027", start_date="2027-04-11", end_date="2027-04-17", location="Šibenik, Kroaci", source_url="https://egmo2027.matematika.hr/", status="confirmed"),
    dict(id="emo-2027", title="EMO 2027", start_date="2027-04-23", end_date="2027-04-29", location="Prishtinë, Kosovë", source_url="https://www.ama.org.al/events/emo-2027/", status="confirmed"),
    dict(id="bmo-2027", title="BMO 2027", start_date="2027-05-04", end_date="2027-05-09", location="Korçë, Shqipëri", source_url="https://www.ama.org.al/events/bmo-2027/", status="confirmed"),
    dict(id="imo-2027", title="IMO 2027", start_date="2027-07-16", end_date="2027-07-26", location="Budapest, Hungari", source_url="https://www.imo-official.org/editions/2027/", status="confirmed"),
]

def is_admin(user):
    return bool(user and (user.role in ("admin", "super_admin") or user.is_superuser))

def can_teach(user, db):
    return bool(user and user.is_active and user.is_verified and not user.is_banned and (is_admin(user) or (user.role == "teacher" and db.query(TeacherApplication.id).filter_by(user_id=user.id, status="approved").first() is not None)))

def require_teacher(user, db):
    if not can_teach(user, db):
        raise HTTPException(403, "Kërkohet një llogari mësuesi e miratuar.")

def classroom_owner(db, classroom_id, user):
    require_teacher(user, db)
    room = db.get(Classroom, classroom_id)
    if not room or (room.teacher_id != user.id and not is_admin(user)):
        raise HTTPException(404, "Grupi nuk u gjet.")
    return room

def serialize_lesson(item):
    def iso(value):
        return (value if value.tzinfo else value.replace(tzinfo=timezone.utc)).isoformat()
    return dict(id=item.id, classroom_id=item.classroom_id, title=item.title,
                starts_at=iso(item.starts_at), ends_at=iso(item.ends_at),
                objectives=item.objectives, notes=item.notes, resource_url=item.resource_url,
                meeting_url=item.meeting_url, published=item.published)

def serialize_event(item):
    return dict(id=item.id, title=item.title, start_date=item.start_date.isoformat(),
                end_date=item.end_date.isoformat(), location=item.location,
                source_url=item.source_url, status=item.status)

@router.get("/overview")
def overview(db: Session = Depends(get_db), user: User = Depends(get_verified_user)):
    if is_admin(user):
        rooms = db.query(Classroom).order_by(Classroom.id).all()
    else:
        enrolled = db.query(Enrollment.classroom_id).filter(Enrollment.student_id == user.id)
        rooms = db.query(Classroom).filter((Classroom.teacher_id == user.id) | Classroom.id.in_(enrolled)).order_by(Classroom.id).all()
    result = []
    for room in rooms:
        manage = can_teach(user, db) and (room.teacher_id == user.id or is_admin(user))
        teacher = db.get(User, room.teacher_id)
        if not manage and (not teacher or not teacher.is_active or teacher.is_banned or not can_teach(teacher, db)):
            continue
        lessons = db.query(Lesson).filter(Lesson.classroom_id == room.id)
        if not manage:
            lessons = lessons.filter(Lesson.published.is_(True))
        members = []
        if manage:
            members = [dict(id=u.id, username=u.username) for u in db.query(User).join(Enrollment, Enrollment.student_id == User.id).filter(Enrollment.classroom_id == room.id).order_by(User.username).all()]
        result.append(dict(id=room.id, title=room.title, subject=room.subject, level=room.level,
                           description=room.description, teacher=teacher.username if teacher else "", manage=manage,
                           members=members, lessons=[serialize_lesson(l) for l in lessons.order_by(Lesson.starts_at).all()]))
    events = {e["id"]: e for e in DEFAULT_EVENTS}
    events.update({e.id: serialize_event(e) for e in db.query(CalendarEvent).all()})
    return dict(role=user.role, can_teach=can_teach(user, db), is_admin=is_admin(user), classrooms=result, events=sorted(events.values(), key=lambda e: e["start_date"]))

@router.post("/classrooms", status_code=201)
def create_classroom(data: ClassroomInput, db: Session = Depends(get_db), user: User = Depends(get_verified_user)):
    require_teacher(user, db)
    room = Classroom(teacher_id=user.id, **data.model_dump())
    db.add(room)
    db.commit()
    db.refresh(room)
    return {"id": room.id}

@router.put("/classrooms/{classroom_id}")
def update_classroom(classroom_id: int, data: ClassroomInput, db: Session = Depends(get_db), user: User = Depends(get_verified_user)):
    room = classroom_owner(db, classroom_id, user)
    for key, value in data.model_dump().items():
        setattr(room, key, value)
    db.commit()
    return {"id": room.id}

@router.post("/classrooms/{classroom_id}/students")
def enroll(classroom_id: int, data: EnrollmentInput, db: Session = Depends(get_db), user: User = Depends(get_verified_user)):
    classroom_owner(db, classroom_id, user)
    student = db.query(User).filter(User.username == data.username.strip(), User.is_verified.is_(True), User.is_active.is_(True), User.is_banned.is_(False), User.role.in_(("user", "student"))).first()
    if not student:
        raise HTTPException(404, "Nuk u gjet një nxënës aktiv me këtë username.")
    if not db.query(Enrollment).filter_by(classroom_id=classroom_id, student_id=student.id).first():
        db.add(Enrollment(classroom_id=classroom_id, student_id=student.id))
        from sqlalchemy.exc import IntegrityError
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
    return {"id": student.id}

@router.delete("/classrooms/{classroom_id}/students/{student_id}")
def unenroll(classroom_id: int, student_id: int, db: Session = Depends(get_db), user: User = Depends(get_verified_user)):
    classroom_owner(db, classroom_id, user)
    db.query(Enrollment).filter_by(classroom_id=classroom_id, student_id=student_id).delete()
    db.commit()
    return {"ok": True}

@router.post("/classrooms/{classroom_id}/lessons", status_code=201)
def create_lesson(classroom_id: int, data: LessonInput, db: Session = Depends(get_db), user: User = Depends(get_verified_user)):
    classroom_owner(db, classroom_id, user)
    lesson = Lesson(classroom_id=classroom_id, **data.model_dump())
    db.add(lesson)
    db.commit()
    db.refresh(lesson)
    return {"id": lesson.id}

@router.put("/classrooms/{classroom_id}/lessons/{lesson_id}")
def update_lesson(classroom_id: int, lesson_id: int, data: LessonInput, db: Session = Depends(get_db), user: User = Depends(get_verified_user)):
    classroom_owner(db, classroom_id, user)
    lesson = db.query(Lesson).filter_by(id=lesson_id, classroom_id=classroom_id).first()
    if not lesson:
        raise HTTPException(404, "Leksioni nuk u gjet.")
    for key, value in data.model_dump().items():
        setattr(lesson, key, value)
    db.commit()
    return {"id": lesson.id}

@router.delete("/classrooms/{classroom_id}/lessons/{lesson_id}")
def delete_lesson(classroom_id: int, lesson_id: int, db: Session = Depends(get_db), user: User = Depends(get_verified_user)):
    classroom_owner(db, classroom_id, user)
    db.query(Lesson).filter_by(id=lesson_id, classroom_id=classroom_id).delete()
    db.commit()
    return {"ok": True}

@router.put("/events/{event_id}")
def save_event(event_id: str, data: EventInput, db: Session = Depends(get_db), user: User = Depends(get_verified_user)):
    if user.role != "admin":
        raise HTTPException(403, "Vetëm administratori mund të ndryshojë eventet zyrtare.")
    if event_id == "new":
        event_id = str(uuid4())
    elif not any(e["id"] == event_id for e in DEFAULT_EVENTS) and not db.get(CalendarEvent, event_id):
        raise HTTPException(404, "Eventi nuk u gjet.")
    event = db.get(CalendarEvent, event_id)
    if event is None:
        event = CalendarEvent(id=event_id, **data.model_dump())
        db.add(event)
    else:
        for key, value in data.model_dump().items():
            setattr(event, key, value)
    db.commit()
    return {"id": event_id}
