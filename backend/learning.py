"""Academic roles, classrooms, lessons and a shared competition calendar."""
from datetime import date, datetime, timezone
from time import time
from collections import defaultdict
from typing import Literal, Optional
from uuid import uuid4
from urllib.parse import urlparse
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy.orm import Session
from database import get_db
from models import User, TeacherApplication, TeacherSubject, Notification, CourseItem
from auth.dependencies import get_verified_user

router = APIRouter(prefix="/learning", tags=["learning"])

from learning_models import Classroom, ClassroomTeacher, Enrollment, Lesson, CalendarEvent, LearningRateBucket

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

class NewLesson(LessonInput):
    repeat_count: int = Field(default=1, ge=1, le=52)
    interval_days: int = Field(default=7, ge=1, le=365)


class EventInput(BaseModel):
    title: str = Field(min_length=1, max_length=150)
    start_date: date
    end_date: date
    location: str = Field(default="", max_length=150)
    source_url: str = Field(min_length=1, max_length=1500)
    status: Literal["confirmed", "tentative", "cancelled"] = "confirmed"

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

def throttle(db, user, action="write", limit=60, seconds=60):
    # Serialize per-account counters in PostgreSQL; shared across workers.
    uid = user.id
    db.query(User.id).filter(User.id == uid).with_for_update().one()
    bucket = db.get(LearningRateBucket, (uid, action))
    window = int(time()) // seconds
    if bucket is None:
        bucket = LearningRateBucket(user_id=uid, action=action, window=window, count=0)
        db.add(bucket)
    if bucket.window != window:
        bucket.window, bucket.count = window, 0
    if bucket.count >= limit:
        db.rollback()
        raise HTTPException(429, "Too many requests", headers={"Retry-After": str(seconds - int(time()) % seconds)})
    bucket.count += 1
    db.commit()

def approved_subjects(db, user):
    return [s[0] for s in db.query(TeacherSubject.subject).filter_by(teacher_id=user.id).order_by(TeacherSubject.subject).all()]

def validate_subject(db, user, subject):
    if not is_admin(user) and subject not in approved_subjects(db, user):
        raise HTTPException(403, "Subject not approved for this teacher")

def can_teach_subject(user, db, subject):
    return can_teach(user, db) and (is_admin(user) or subject in approved_subjects(db,user))

def teaching_classroom_filter(db, user):
    """SQL predicate for classes the user is allowed to teach, including co-teachers."""
    if is_admin(user):
        return Classroom.archived.is_(False)
    if not can_teach(user, db):
        return Classroom.id.is_(None)
    assigned = db.query(ClassroomTeacher.classroom_id).filter_by(teacher_id=user.id)
    approved = db.query(TeacherApplication.user_id).filter_by(status="approved")
    active_owners = db.query(User.id).filter(User.is_active.is_(True), User.is_verified.is_(True), User.is_banned.is_(False),
        (User.role.in_(("admin", "super_admin"))) | User.is_superuser.is_(True) | ((User.role == "teacher") & User.id.in_(approved)))
    admin_owners = db.query(User.id).filter(User.role.in_(("admin", "super_admin")) | User.is_superuser.is_(True))
    owner_subject_ok = Classroom.teacher_id.in_(admin_owners) | db.query(TeacherSubject.id).filter(
        TeacherSubject.teacher_id == Classroom.teacher_id, TeacherSubject.subject == Classroom.subject).exists()
    return (Classroom.archived.is_(False) & ((Classroom.teacher_id == user.id) | Classroom.id.in_(assigned))
        & Classroom.subject.in_(approved_subjects(db, user)) & Classroom.teacher_id.in_(active_owners) & owner_subject_ok)

def can_manage_classroom(db, room, user):
    if not room or room.archived or not can_teach_subject(user, db, room.subject):
        return False
    if is_admin(user):
        return True
    # Keep the existing owner eligibility rule for students and co-teachers.
    if not can_teach_subject(db.get(User, room.teacher_id), db, room.subject):
        return False
    return room.teacher_id == user.id or db.get(ClassroomTeacher, (room.id, user.id)) is not None

def can_access_classroom(db, classroom_id, user):
    room = db.get(Classroom, classroom_id)
    if not room or room.archived:
        return False
    if is_admin(user):
        return True
    teacher = db.get(User, room.teacher_id)
    if not can_teach_subject(teacher, db, room.subject):
        return False
    if can_manage_classroom(db, room, user):
        return True
    return db.query(Enrollment.id).filter_by(classroom_id=room.id, student_id=user.id, status="accepted").first() is not None

def classroom_owner(db, classroom_id, user, *, creator_only=False):
    require_teacher(user, db)
    room = db.get(Classroom, classroom_id)
    if not can_manage_classroom(db, room, user) or (creator_only and not (is_admin(user) or room.teacher_id == user.id)):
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
def overview(offset: int = 0, db: Session = Depends(get_db), user: User = Depends(get_verified_user)):
    if offset < 0:
        raise HTTPException(422, "Invalid offset")
    throttle(db, user, "overview", 90)
    admin = is_admin(user)
    teaching = can_teach(user, db)
    q = db.query(Classroom).filter(Classroom.archived.is_(False))
    if not admin:
        enrolled = db.query(Enrollment.classroom_id).filter_by(student_id=user.id, status="accepted")
        q = q.filter(teaching_classroom_filter(db, user) | Classroom.id.in_(enrolled))
    # Filter revoked teachers in SQL before pagination.
    approved = db.query(TeacherApplication.user_id).filter_by(status="approved")
    active_teachers = db.query(User.id).filter(User.is_active.is_(True), User.is_verified.is_(True), User.is_banned.is_(False),
        (User.role.in_(("admin","super_admin"))) | User.is_superuser.is_(True) | ((User.role == "teacher") & User.id.in_(approved)))
    admin_teachers = db.query(User.id).filter(User.role.in_(("admin","super_admin")) | User.is_superuser.is_(True))
    subject_ok = Classroom.teacher_id.in_(admin_teachers) | db.query(TeacherSubject.id).filter(TeacherSubject.teacher_id == Classroom.teacher_id,TeacherSubject.subject == Classroom.subject).exists()
    if not admin:
        q = q.filter(Classroom.teacher_id.in_(active_teachers),subject_ok)
    rooms = q.order_by(Classroom.id).offset(offset).limit(21).all()
    more = len(rooms) > 20
    rooms = rooms[:20]
    ids = [r.id for r in rooms]
    managed = {r.id for r in rooms if can_manage_classroom(db, r, user)}
    teachers = {u.id: u.username for u in db.query(User).filter(User.id.in_([r.teacher_id for r in rooms])).all()}
    additional_teachers = defaultdict(list)
    for room_id, teacher in db.query(ClassroomTeacher.classroom_id, User).join(User, User.id == ClassroomTeacher.teacher_id).filter(
            ClassroomTeacher.classroom_id.in_(ids)).order_by(User.username).all():
        room = next(r for r in rooms if r.id == room_id)
        # Creators/admins can see and remove even a revoked assignment.
        if admin or room.teacher_id == user.id or can_teach_subject(teacher, db, room.subject):
            additional_teachers[room_id].append(dict(id=teacher.id, username=teacher.username))
    lessons = defaultdict(list)
    for lesson in db.query(Lesson).filter(Lesson.classroom_id.in_(ids), (Lesson.published.is_(True)) | Lesson.classroom_id.in_(managed)).order_by(Lesson.starts_at).all():
        lessons[lesson.classroom_id].append(serialize_lesson(lesson))
    members = defaultdict(list)
    for room_id, uid, username in db.query(Enrollment.classroom_id, User.id, User.username).join(User, User.id == Enrollment.student_id).filter(Enrollment.classroom_id.in_(managed), Enrollment.status == "accepted").order_by(User.username).all():
        members[room_id].append(dict(id=uid, username=username))
    result = [dict(id=r.id, title=r.title, subject=r.subject, level=r.level, description=r.description,
        teacher=teachers.get(r.teacher_id, ""), teachers=[dict(id=r.teacher_id, username=teachers.get(r.teacher_id, ""), creator=True), *additional_teachers[r.id]],
        manage=r.id in managed, manage_teachers=r.id in managed and (admin or r.teacher_id == user.id),
        members=members[r.id], lessons=lessons[r.id]) for r in rooms]
    invites = [dict(id=e.id, classroom_id=r.id, title=r.title, teacher=u.username) for e,r,u in
        db.query(Enrollment,Classroom,User).join(Classroom,Classroom.id==Enrollment.classroom_id).join(User,User.id==Classroom.teacher_id)
        .filter(Enrollment.student_id==user.id, Enrollment.status=="pending", Classroom.archived.is_(False), Classroom.teacher_id.in_(active_teachers),subject_ok).order_by(Enrollment.id).limit(100).all()]
    events = {e["id"]: e for e in DEFAULT_EVENTS}
    events.update({e.id: serialize_event(e) for e in db.query(CalendarEvent).order_by(CalendarEvent.start_date.desc()).limit(500).all()})
    return dict(role=user.role, can_teach=teaching, is_admin=admin, classrooms=result, invitations=invites,
        approved_subjects=approved_subjects(db,user) if teaching and not admin else [], next_offset=offset+20 if more else None,
        events=sorted(events.values(), key=lambda e: e["start_date"]))

@router.post("/classrooms", status_code=201)
def create_classroom(data: ClassroomInput, db: Session = Depends(get_db), user: User = Depends(get_verified_user)):
    require_teacher(user, db)
    throttle(db, user)
    validate_subject(db, user, data.subject)
    db.query(User.id).filter_by(id=user.id).with_for_update().one()
    if db.query(Classroom).filter_by(teacher_id=user.id, archived=False).count() >= 50:
        raise HTTPException(409, "Classroom limit reached")
    room = Classroom(teacher_id=user.id, **data.model_dump())
    db.add(room)
    db.commit()
    db.refresh(room)
    return {"id": room.id}

@router.put("/classrooms/{classroom_id}")
def update_classroom(classroom_id: int, data: ClassroomInput, db: Session = Depends(get_db), user: User = Depends(get_verified_user)):
    throttle(db, user)
    room = classroom_owner(db, classroom_id, user, creator_only=True)
    db.query(Classroom.id).filter_by(id=room.id).with_for_update().one()
    validate_subject(db, db.get(User, room.teacher_id), data.subject)
    if data.subject != room.subject:
        assigned = db.query(User).join(ClassroomTeacher, ClassroomTeacher.teacher_id == User.id).filter(ClassroomTeacher.classroom_id == room.id)
        if any(not can_teach_subject(teacher, db, data.subject) for teacher in assigned.all()):
            raise HTTPException(409, "Remove teachers not approved for the new subject first")
    if data.subject != room.subject and db.query(CourseItem.id).filter_by(classroom_id=room.id).first():
        raise HTTPException(409, "Cannot change the subject of a classroom with assignments")
    for key, value in data.model_dump().items():
        setattr(room, key, value)
    db.commit()
    return {"id": room.id}

@router.post("/classrooms/{classroom_id}/teachers", status_code=201)
def add_classroom_teacher(classroom_id: int, data: EnrollmentInput, db: Session = Depends(get_db), user: User = Depends(get_verified_user)):
    throttle(db, user)
    room = classroom_owner(db, classroom_id, user, creator_only=True)
    db.query(Classroom.id).filter_by(id=room.id).with_for_update().one()
    teacher = db.query(User).filter_by(username=data.username.strip()).first()
    if not can_teach_subject(teacher, db, room.subject):
        raise HTTPException(404, "Eligible teacher not found")
    if teacher.id != room.teacher_id and not db.get(ClassroomTeacher, (room.id, teacher.id)):
        if db.query(ClassroomTeacher).filter_by(classroom_id=room.id).count() >= 20:
            raise HTTPException(409, "Classroom teacher limit reached")
        db.add(ClassroomTeacher(classroom_id=room.id, teacher_id=teacher.id))
    db.commit()
    return {"id": teacher.id}

@router.delete("/classrooms/{classroom_id}/teachers/{teacher_id}")
def remove_classroom_teacher(classroom_id: int, teacher_id: int, db: Session = Depends(get_db), user: User = Depends(get_verified_user)):
    throttle(db, user)
    room = classroom_owner(db, classroom_id, user, creator_only=True)
    db.query(Classroom.id).filter_by(id=room.id).with_for_update().one()
    if teacher_id == room.teacher_id:
        raise HTTPException(409, "Cannot remove classroom creator")
    db.query(ClassroomTeacher).filter_by(classroom_id=room.id, teacher_id=teacher_id).delete()
    db.commit()
    return {"ok": True}

@router.post("/classrooms/{classroom_id}/students", status_code=202)
def enroll(classroom_id: int, data: EnrollmentInput, db: Session = Depends(get_db), user: User = Depends(get_verified_user)):
    throttle(db, user, "invite", 15, 3600)
    room = classroom_owner(db, classroom_id, user)
    # Lock the room for concurrent invitations; return the same response for unknown,
    # ineligible or already enrolled accounts.
    db.query(Classroom.id).filter_by(id=room.id).with_for_update().one()
    if db.query(Enrollment).filter_by(classroom_id=room.id).count() >= 200:
        raise HTTPException(409, "Classroom membership limit reached")
    student = db.query(User).filter(User.username == data.username.strip(), User.is_verified.is_(True), User.is_active.is_(True), User.is_banned.is_(False), User.role.in_(("user", "student"))).first()
    entry = db.query(Enrollment).filter_by(classroom_id=room.id, student_id=student.id).first() if student else None
    # Someone who declined, left or was removed can be invited again and decides anew.
    if student and (entry is None or entry.status == "declined"):
        if entry is None:
            entry = Enrollment(classroom_id=room.id, student_id=student.id)
            db.add(entry)
        entry.status = "pending"
        db.flush()
        en = student.preferred_language == "en"
        db.add(Notification(user_id=student.id,type="classroom_invitation",title="Classroom invitation" if en else "Ftesë në grup",
            message=room.title, data={"link":"/learning", "invitation_id":entry.id, "actor":user.username, "subject":room.title}))
        db.commit()
    return {"accepted": True}

class InvitationDecision(BaseModel):
    accept: bool

@router.post("/invitations/{invitation_id}")
def respond_invitation(invitation_id: int, data: InvitationDecision, db: Session = Depends(get_db), user: User = Depends(get_verified_user)):
    throttle(db, user)
    entry = db.query(Enrollment).filter_by(id=invitation_id, student_id=user.id, status="pending").with_for_update().first()
    if not entry:
        raise HTTPException(404, "Invitation not found")
    room = db.get(Classroom, entry.classroom_id)
    if not room or room.archived or not can_teach_subject(db.get(User, room.teacher_id), db, room.subject):
        raise HTTPException(404, "Invitation not found")
    entry.status = "accepted" if data.accept else "declined"
    db.commit()
    return {"ok": True}

@router.delete("/classrooms/{classroom_id}/membership")
def leave_classroom(classroom_id: int, db: Session = Depends(get_db), user: User = Depends(get_verified_user)):
    throttle(db, user)
    entry = db.query(Enrollment).filter_by(classroom_id=classroom_id, student_id=user.id).with_for_update().first()
    if entry:
        entry.status = "declined"
        db.commit()
    return {"ok": True}

@router.delete("/classrooms/{classroom_id}/students/{student_id}")
def unenroll(classroom_id: int, student_id: int, db: Session = Depends(get_db), user: User = Depends(get_verified_user)):
    throttle(db, user)
    classroom_owner(db, classroom_id, user)
    entry = db.query(Enrollment).filter_by(classroom_id=classroom_id, student_id=student_id, status="accepted").with_for_update().first()
    if entry:
        entry.status = "declined"
    db.commit()
    return {"ok": True}

@router.delete("/classrooms/{classroom_id}")
def archive_classroom(classroom_id: int, db: Session = Depends(get_db), user: User = Depends(get_verified_user)):
    throttle(db, user)
    room = classroom_owner(db, classroom_id, user, creator_only=True)
    room.archived = True
    db.commit()
    return {"ok": True}

@router.post("/classrooms/{classroom_id}/lessons", status_code=201)
def create_lesson(classroom_id: int, data: NewLesson, db: Session = Depends(get_db), user: User = Depends(get_verified_user)):
    throttle(db, user)
    classroom_owner(db, classroom_id, user)
    db.query(Classroom.id).filter_by(id=classroom_id).with_for_update().one()
    from datetime import timedelta
    from phase2_service import TIRANA
    if db.query(Lesson).filter_by(classroom_id=classroom_id).count() + data.repeat_count > 200:
        raise HTTPException(409, "Lesson limit reached")
    fields = data.model_dump(exclude={"repeat_count", "interval_days", "starts_at", "ends_at"})
    first = data.starts_at.astimezone(TIRANA)
    duration = data.ends_at.astimezone(timezone.utc) - data.starts_at.astimezone(timezone.utc)
    lessons = []
    for index in range(data.repeat_count):
        local = first + timedelta(days=index * data.interval_days) if index else first
        start = local.astimezone(timezone.utc)
        lessons.append(Lesson(classroom_id=classroom_id, starts_at=start,
                              ends_at=start + duration, **fields))
    db.add_all(lessons)
    db.flush()
    ids = [lesson.id for lesson in lessons]
    db.commit()
    return {"id": ids[0], "ids": ids}

@router.put("/classrooms/{classroom_id}/lessons/{lesson_id}")
def update_lesson(classroom_id: int, lesson_id: int, data: LessonInput, db: Session = Depends(get_db), user: User = Depends(get_verified_user)):
    throttle(db, user)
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
    throttle(db, user)
    classroom_owner(db, classroom_id, user)
    # Do not detach a draft-linked assignment and accidentally expose it.
    db.query(Classroom.id).filter_by(id=classroom_id).with_for_update().one()
    if db.query(CourseItem.id).filter_by(lesson_id=lesson_id, classroom_id=classroom_id).first():
        raise HTTPException(409, "Lesson has linked materials; keep it unpublished instead")
    db.query(Lesson).filter_by(id=lesson_id, classroom_id=classroom_id).delete()
    db.commit()
    return {"ok": True}

@router.put("/events/{event_id}")
def save_event(event_id: str, data: EventInput, db: Session = Depends(get_db), user: User = Depends(get_verified_user)):
    if not is_admin(user):
        raise HTTPException(403, "Vetëm administratori mund të ndryshojë eventet zyrtare.")
    throttle(db, user)
    if event_id == "new":
        if db.query(CalendarEvent).count() >= 500:
            raise HTTPException(409, "Calendar event limit reached")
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
