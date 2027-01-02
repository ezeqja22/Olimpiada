"""Authorization, consent, and shared learning workflow regressions."""
from datetime import date, datetime, timedelta, timezone
from uuid import uuid4
import pytest
from fastapi.testclient import TestClient
from database import SessionLocal, engine
from main import app
from auth.utils import create_jwt
from models import Base, User, TeacherApplication, TeacherSubject, Notification
from learning_models import Enrollment

@pytest.fixture
def actors():
    Base.metadata.create_all(engine)
    db=SessionLocal()
    ident=uuid4().hex[:12]
    accounts={}
    for name,role in (("teacher","teacher"),("other","teacher"),("unapproved","teacher"),("student","student"),("stranger","student"),("admin","super_admin")):
        u=User(username=ident+name,email=ident+name+"@example.org",password_hash="unused",role=role,is_active=True,is_verified=True,is_banned=False)
        db.add(u);db.flush()
        accounts[name]={"id":u.id,"username":u.username}
        if name in ("teacher","other"):
            db.add(TeacherApplication(user_id=u.id,first_name="Test",last_name="Teacher",birth_date=date(1990,1,1),bio="Synthetic teacher",subject="Mathematics",status="approved",id_photo_key="",portrait_key=""))
            db.add(TeacherSubject(teacher_id=u.id,subject="Mathematics"))
    db.commit()
    for a in accounts.values():
        a["headers"]={"Authorization":"Bearer "+create_jwt(a["id"],db)}
    yield TestClient(app), db, accounts
    db.close()

ROOM={"title":"Private math classroom","subject":"Mathematics","level":"School","description":"Private"}
def lesson(published=False):
    start=datetime.now(timezone.utc)+timedelta(days=1)
    return {"title":"Secret lesson","starts_at":start.isoformat(),"ends_at":(start+timedelta(hours=1)).isoformat(),"meeting_url":"https://meet.google.com/abc-defg-hij","published":published}

def test_classroom_consent_and_assignment_isolation(actors):
    c,db,a=actors
    h=lambda key:a[key]["headers"]
    assert c.post("/learning/classrooms",json=ROOM,headers=h("unapproved")).status_code==403
    assert c.post("/learning/classrooms",json=ROOM,headers=h("student")).status_code==403
    assert c.post("/learning/classrooms",json={**ROOM,"subject":"Physics"},headers=h("teacher")).status_code==403
    created=c.post("/learning/classrooms",json=ROOM,headers=h("teacher"))
    assert created.status_code==201,created.text
    rid=created.json()["id"];url=f"/learning/classrooms/{rid}"
    assert c.put(url,json=ROOM,headers=h("other")).status_code==404
    assert c.post(url+"/lessons",json=lesson(),headers=h("other")).status_code==404
    r=c.post(url+"/lessons",json=lesson(),headers=h("teacher"));assert r.status_code==201,r.text
    lid=r.json()["id"]
    payload={"kind":"homework","classroom_id":rid,"lesson_id":lid,"title":"Private homework","subject":"Mathematics","body":"Private question","published_at":(datetime.utcnow()-timedelta(minutes=1)).isoformat()}
    assert c.post("/core/courses/admin/items",json=payload,headers=h("other")).status_code==404
    r=c.post("/core/courses/admin/items",json=payload,headers=h("teacher"));assert r.status_code==200,r.text
    iid=r.json()["id"]
    assert c.get("/learning/overview",headers=h("student")).json()["classrooms"]==[]
    unknown=c.post(url+"/students",json={"username":"nonexistent"},headers=h("teacher"))
    invite=c.post(url+"/students",json={"username":a["student"]["username"]},headers=h("teacher"))
    assert invite.status_code==unknown.status_code==202 and invite.json()==unknown.json()
    assert c.post(url+"/students",json={"username":a["student"]["username"]},headers=h("teacher")).status_code==202
    db.expire_all()
    assert db.query(Enrollment).filter_by(classroom_id=rid,student_id=a["student"]["id"]).count()==1
    assert db.query(Notification).filter_by(user_id=a["student"]["id"],type="classroom_invitation").count()==1
    pending=c.get("/learning/overview",headers=h("student")).json()
    assert pending["classrooms"]==[] and len(pending["invitations"])==1
    inv=pending["invitations"][0]["id"]
    assert c.post(f"/learning/invitations/{inv}",json={"accept":True},headers=h("stranger")).status_code==404
    assert c.post(f"/learning/invitations/{inv}",json={"accept":True},headers=h("student")).status_code==200
    student=c.get("/learning/overview",headers=h("student")).json()["classrooms"][0]
    assert student["lessons"]==[] and student["members"]==[]
    assert c.get(f"/core/courses/items?classroom_id={rid}",headers=h("student")).json()==[]
    assert c.post(f"/core/courses/items/{iid}/submit",json={"answers":"answer"},headers=h("student")).status_code==403
    assert c.put(url+f"/lessons/{lid}",json=lesson(True),headers=h("teacher")).status_code==200
    assert c.get(f"/core/courses/items?classroom_id={rid}&lesson_id={lid}",headers=h("student")).json()[0]["id"]==iid
    assert c.get(f"/core/courses/items?classroom_id={rid}",headers=h("stranger")).status_code==404
    from unittest.mock import patch
    with patch("file_storage.put", return_value="homework/00000000-0000-4000-8000-000000000000"):
        assert c.post(f"/core/courses/items/{iid}/document",files={"file":("proof.pdf",b"%PDF-1.4 proof")},headers=h("student")).status_code==200
    assert c.get(f"/experience/teacher/courses/{iid}/submissions",headers=h("other")).status_code==404
    results=c.get(f"/experience/teacher/courses/{iid}/submissions",headers=h("teacher"))
    assert results.status_code==200 and len(results.json())==1
    assert c.delete(url+f"/lessons/{lid}",headers=h("teacher")).status_code==409
    assert c.delete(url+"/membership",headers=h("student")).status_code==200
    assert c.get(f"/core/courses/items?classroom_id={rid}",headers=h("student")).status_code==404
    assert c.post(f"/core/courses/items/{iid}/submit",json={"answers":"answer"},headers=h("student")).status_code==403
    assert c.get("/learning/overview",headers=h("student")).json()["classrooms"]==[]

def test_calendar_admin_and_throttling(actors):
    c,db,a=actors
    h=lambda key:a[key]["headers"]
    event={"title":"Synthetic calendar event","start_date":"2027-01-01","end_date":"2027-01-01","source_url":"https://example.org","status":"cancelled"}
    assert c.put("/learning/events/new",json=event,headers=h("student")).status_code==403
    assert c.put("/learning/events/new",json=event,headers=h("admin")).status_code==200
    r=c.post("/learning/classrooms",json=ROOM,headers=h("teacher"))
    assert r.status_code==201,r.text
    url=f'/learning/classrooms/{r.json()["id"]}/students'
    for n in range(15):
        assert c.post(url,json={"username":f"unknown{n}"},headers=h("teacher")).status_code==202
    assert c.post(url,json={"username":"unknown"},headers=h("teacher")).status_code==429

def test_classroom_notices_follow_consent_and_publication(actors,monkeypatch):
    from phase3_jobs import send_due_learning_notices
    c,db,a=actors
    h=lambda key:a[key]["headers"]
    rid=c.post("/learning/classrooms",json=ROOM,headers=h("teacher")).json()["id"]
    url=f"/learning/classrooms/{rid}"
    lid=c.post(url+"/lessons",json=lesson(),headers=h("teacher")).json()["id"]
    title="Privacy notice "+uuid4().hex
    payload={"kind":"homework","classroom_id":rid,"lesson_id":lid,"title":title,"subject":"Mathematics","body":"Private question","published_at":(datetime.utcnow()-timedelta(minutes=1)).isoformat()}
    response=c.post("/core/courses/admin/items",json=payload,headers=h("teacher"))
    assert response.status_code==200,response.text
    for key in ("student","stranger"):
        assert c.post(url+"/students",json={"username":a[key]["username"]},headers=h("teacher")).status_code==202
    inv=c.get("/learning/overview",headers=h("student")).json()["invitations"][0]["id"]
    assert c.post(f"/learning/invitations/{inv}",json={"accept":True},headers=h("student")).status_code==200
    sent=[]
    monkeypatch.setattr("phase3_jobs.enqueue_notice",lambda db,user,key,data: sent.append((user.id,data["title"],data["link"])))
    send_due_learning_notices(db)
    assert not [row for row in sent if row[1]==title]
    assert c.put(url+f"/lessons/{lid}",json=lesson(True),headers=h("teacher")).status_code==200
    db.expire_all()
    send_due_learning_notices(db)
    assert [row for row in sent if row[1]==title]==[(a["student"]["id"],title,f"/learning?tab=materials&kind=homework&room={rid}&lesson={lid}")]
    db.query(TeacherSubject).filter_by(teacher_id=a["teacher"]["id"],subject="Mathematics").delete()
    db.commit()
    assert c.get("/learning/overview",headers=h("student")).json()["classrooms"]==[]
    assert c.get(f"/core/courses/items?classroom_id={rid}",headers=h("student")).status_code==404
    assert c.put(url,json=ROOM,headers=h("teacher")).status_code==404
    assert c.get("/learning/overview",headers=h("stranger")).json()["invitations"]==[]


def test_admin_classroom_with_multiple_teachers(actors):
    c, db, a = actors
    h = lambda key: a[key]["headers"]
    rid = c.post("/learning/classrooms", json=ROOM, headers=h("admin")).json()["id"]
    url = f"/learning/classrooms/{rid}"
    teacher_url = url + "/teachers"
    assert c.post(teacher_url, json={"username": a["teacher"]["username"]}, headers=h("other")).status_code == 404
    for key in ("student", "unapproved"):
        assert c.post(teacher_url, json={"username": a[key]["username"]}, headers=h("admin")).status_code == 404
    for key in ("teacher", "other", "teacher"):
        assert c.post(teacher_url, json={"username": a[key]["username"]}, headers=h("admin")).status_code == 201
    teacher_view = c.get("/learning/overview", headers=h("teacher")).json()["classrooms"]
    room = next(r for r in teacher_view if r["id"] == rid)
    assert room["manage"] and not room["manage_teachers"]
    assert {t["id"] for t in room["teachers"]} == {a[k]["id"] for k in ("admin", "teacher", "other")}
    assert c.delete(teacher_url + "/" + str(a["other"]["id"]), headers=h("teacher")).status_code == 404
    assert c.delete(teacher_url + "/" + str(a["admin"]["id"]), headers=h("admin")).status_code == 409
    assert c.delete(url, headers=h("teacher")).status_code == 404
    assert c.put(url, json=ROOM, headers=h("teacher")).status_code == 404

    lid = c.post(url + "/lessons", json=lesson(), headers=h("teacher")).json()["id"]
    payload = {"kind": "homework", "classroom_id": rid, "lesson_id": lid, "title": "Shared homework",
               "subject": "Mathematics", "body": "Private question",
               "published_at": (datetime.utcnow() - timedelta(minutes=1)).isoformat()}
    item = c.post("/core/courses/admin/items", json=payload, headers=h("teacher"))
    assert item.status_code == 200, item.text
    iid = item.json()["id"]
    assert c.get(f"/core/courses/items?classroom_id={rid}", headers=h("other")).json()[0]["id"] == iid
    assert c.get("/experience/teacher/courses", headers=h("other")).status_code == 200
    assert iid in {i["id"] for i in c.get("/experience/teacher/courses", headers=h("other")).json()}
    assert c.get(f"/experience/teacher/courses/{iid}/submissions", headers=h("other")).status_code == 200
    assert c.post(url + "/students", json={"username": a["student"]["username"]}, headers=h("other")).status_code == 202
    invitations = c.get("/learning/overview", headers=h("student")).json()["invitations"]
    inv = next(i for i in invitations if i["classroom_id"] == rid)
    assert c.post(f'/learning/invitations/{inv["id"]}', json={"accept": True}, headers=h("student")).status_code == 200
    assert c.get(f"/experience/progress/{a['student']['id']}", headers=h("other")).status_code == 200
    assert c.get(f"/core/courses/items?classroom_id={rid}", headers=h("student")).json() == []
    assert c.put(url + f"/lessons/{lid}", json=lesson(True), headers=h("other")).status_code == 200
    assert c.get(f"/core/courses/items?classroom_id={rid}", headers=h("student")).json()[0]["id"] == iid

    assert c.delete(teacher_url + "/" + str(a["teacher"]["id"]), headers=h("admin")).status_code == 200
    assert rid not in {r["id"] for r in c.get("/learning/overview", headers=h("teacher")).json()["classrooms"]}
    assert c.get(f"/core/courses/items?classroom_id={rid}", headers=h("teacher")).status_code == 404
    assert c.get(f"/experience/teacher/courses/{iid}/submissions", headers=h("teacher")).status_code == 404
    assert c.delete(f"/core/courses/admin/items/{iid}", headers=h("teacher")).status_code == 404
    assert iid not in {i["id"] for i in c.get("/core/courses/admin/items", headers=h("teacher")).json()}
    assert c.get(f"/experience/progress/{a['student']['id']}", headers=h("teacher")).status_code == 404
    assert c.get(f"/core/courses/items?classroom_id={rid}", headers=h("student")).json()[0]["id"] == iid
    assert c.get(f"/experience/teacher/courses/{iid}/submissions", headers=h("other")).status_code == 200

def test_recurring_lessons_and_combined_publication(actors):
    client, db, accounts = actors
    headers = accounts["teacher"]["headers"]
    rid = client.post("/learning/classrooms", json=ROOM, headers=headers).json()["id"]
    response = client.post(f"/learning/classrooms/{rid}/lessons", headers=headers,
                           json={**lesson(True), "repeat_count": 3, "interval_days": 7})
    assert response.status_code == 201, response.text
    assert len(response.json()["ids"]) == 3
    data = dict(kind="material", classroom_id=rid, lesson_id=response.json()["id"],
                title="Algebra", subject="Mathematics", body="Lesson", homework="Exercises",
                published_at=datetime.utcnow().isoformat())
    response = client.post("/core/courses/admin/items", json=data, headers=headers)
    assert response.status_code == 200, response.text
    from models import CourseItem
    task = db.get(CourseItem, response.json()["homework_id"])
    assert task.kind == "homework" and task.lesson_id == data["lesson_id"]
    assert task.body == "Exercises" and task.classroom_id == rid
