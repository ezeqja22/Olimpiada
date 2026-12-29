"""Idempotent publication notices. Schedule every minute with weekly cron."""
from datetime import datetime, timedelta
from sqlalchemy.orm import Session
from models import (User,CourseItem,ContentEventDelivery,ForumMembership,Forum,WeeklyChallenge,WeeklySubmission)
from phase2_service import can_enter_forum
from phase2_routes import can_access_course
from learning_models import Enrollment
from phase1_service import has_feature
from phase3_service import enqueue_notice

def send_due_learning_notices(db:Session,now=None):
    now=now or datetime.utcnow()
    items=db.query(CourseItem).filter(CourseItem.published_at<=now, CourseItem.archived.is_(False),
                                        CourseItem.published_at>=now-timedelta(days=3),
                                        CourseItem.kind.in_(("homework","test"))).all()
    created=0
    for item in items:
        if item.classroom_id is not None:
            users=db.query(Enrollment.student_id).filter_by(classroom_id=item.classroom_id,status="accepted")
            targets=db.query(User).filter(User.id.in_(users),User.is_active.is_(True),User.is_verified.is_(True),User.is_banned.is_(False)).all()
        elif item.forum_id:
            users=[r[0] for r in db.query(ForumMembership.user_id).filter_by(
                forum_id=item.forum_id,is_active=True,is_banned=False).all()]
            targets=db.query(User).filter(User.id.in_(users),User.is_active.is_(True)).all()
        else:
            # Teachers and parents can follow global coursework just like students.
            targets=db.query(User).filter(User.is_active.is_(True),
                User.role.in_(("student","user","teacher","parent"))).all()
        for u in targets:
            if not has_feature(u,"material"):continue
            if item.classroom_id is not None and not can_access_course(item,u,db):
                continue
            if item.forum_id and not can_enter_forum(u,db.get(Forum,item.forum_id),db):
                continue
            event="course:"+str(item.id)
            if db.query(ContentEventDelivery).filter_by(event_key=event,recipient_user_id=u.id).first():
                continue
            # UniqueConstraint guarantees that a repeated scheduled execution doesn't duplicate notices.
            db.add(ContentEventDelivery(event_key=event,recipient_user_id=u.id,created_at=now))
            link=f"/learning?tab=materials&kind={item.kind}"
            if item.classroom_id is not None:
                link+=f"&room={item.classroom_id}"
                if item.lesson_id is not None:
                    link+=f"&lesson={item.lesson_id}"
            enqueue_notice(db,u,"new_homework" if item.kind=="homework" else "new_test",
                            {"name":u.username,"title":item.title,"link":link,
                             "due_at":item.due_at.isoformat() if item.due_at else None})
            db.commit()
            created+=1
            if created>=30:
                return created
    return created
