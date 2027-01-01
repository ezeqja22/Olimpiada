"""SQLAlchemy models for the academic planning workspace."""
from sqlalchemy import false, CheckConstraint, Boolean, Column, Date, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from database import Base

class Classroom(Base):
    __tablename__ = "learning_classrooms"
    id = Column(Integer, primary_key=True)
    teacher_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(150), nullable=False)
    subject = Column(String(80), nullable=False)
    level = Column(String(80), nullable=False)
    description = Column(Text, nullable=False, default="")
    archived = Column(Boolean, nullable=False, default=False, server_default=false())

class ClassroomTeacher(Base):
    """Additional teaching staff. The existing teacher_id remains the creator."""
    __tablename__ = "learning_classroom_teachers"
    classroom_id = Column(Integer, ForeignKey("learning_classrooms.id", ondelete="CASCADE"), primary_key=True)
    teacher_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True)

class Enrollment(Base):
    __tablename__ = "learning_enrollments"
    __table_args__ = (UniqueConstraint("classroom_id", "student_id"), CheckConstraint("status in (\'pending\', \'accepted\', \'declined\')", name="ck_learning_enrollment_status"))
    id = Column(Integer, primary_key=True)
    classroom_id = Column(Integer, ForeignKey("learning_classrooms.id", ondelete="CASCADE"), nullable=False, index=True)
    student_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    status = Column(String(20), nullable=False, default="pending", server_default="pending")

class Lesson(Base):
    __tablename__ = "learning_lessons"
    id = Column(Integer, primary_key=True)
    classroom_id = Column(Integer, ForeignKey("learning_classrooms.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(150), nullable=False)
    starts_at = Column(DateTime(timezone=True), nullable=False, index=True)
    ends_at = Column(DateTime(timezone=True), nullable=False)
    objectives = Column(Text, nullable=False, default="")
    notes = Column(Text, nullable=False, default="")
    resource_url = Column(String(1500), nullable=False, default="")
    meeting_url = Column(String(1500), nullable=False, default="")
    published = Column(Boolean, nullable=False, default=False)

class CalendarEvent(Base):
    __tablename__ = "learning_calendar_events"
    id = Column(String(80), primary_key=True)
    title = Column(String(150), nullable=False)
    start_date = Column(Date, nullable=False)
    end_date = Column(Date, nullable=False)
    location = Column(String(150), nullable=False, default="")
    source_url = Column(String(1500), nullable=False)
    status = Column(String(20), nullable=False, default="confirmed")


class LearningRateBucket(Base):
    __tablename__ = "learning_rate_buckets"
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    action = Column(String(30), primary_key=True)
    window = Column(Integer, nullable=False)
    count = Column(Integer, nullable=False)
