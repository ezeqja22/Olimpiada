"""SQLAlchemy models for the academic planning workspace."""
from sqlalchemy import Boolean, Column, Date, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from database import Base

class Classroom(Base):
    __tablename__ = "learning_classrooms"
    id = Column(Integer, primary_key=True)
    teacher_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(150), nullable=False)
    subject = Column(String(80), nullable=False)
    level = Column(String(80), nullable=False)
    description = Column(Text, nullable=False, default="")

class Enrollment(Base):
    __tablename__ = "learning_enrollments"
    __table_args__ = (UniqueConstraint("classroom_id", "student_id"),)
    id = Column(Integer, primary_key=True)
    classroom_id = Column(Integer, ForeignKey("learning_classrooms.id", ondelete="CASCADE"), nullable=False, index=True)
    student_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)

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

