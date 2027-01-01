"""Inspect a disposable CI PostgreSQL schema without printing secrets."""
from sqlalchemy import inspect, text
from database import engine

with engine.connect() as conn:
    assert engine.url.host == "127.0.0.1" and engine.url.database == "learning_ci", "Disposable CI database only"
    assert conn.execute(text("select version_num from alembic_version")).scalar_one() == "88f2716"
    inspector=inspect(conn)
    tables={"learning_classrooms","learning_classroom_teachers","learning_enrollments","learning_lessons","learning_calendar_events","learning_rate_buckets","course_files","parent_result_deliveries"}
    assert tables <= set(inspector.get_table_names())
    assert set(inspector.get_pk_constraint("learning_classroom_teachers")["constrained_columns"]) == {"classroom_id", "teacher_id"}
    assert {"classroom_id","lesson_id"} <= {c["name"] for c in inspector.get_columns("course_items")}
    assert "editorial" in {c["name"] for c in inspector.get_columns("olympiad_guides")}
    assert {"archived"} <= {c["name"] for c in inspector.get_columns("learning_classrooms")}
    assert "status" in {c["name"] for c in inspector.get_columns("learning_enrollments")}
    for table in ("problems", "drafts"):
        assert "competition_level" in {c["name"] for c in inspector.get_columns(table)}
    assert {"parent_email", "email_sent_at"} <= {c["name"] for c in inspector.get_columns("parent_student_links")}
    assert {"phone", "levels", "qualifications", "profile_link"} <= {c["name"] for c in inspector.get_columns("teacher_applications")}
    assert {"topic", "archived"} <= {c["name"] for c in inspector.get_columns("course_items")}
    assert "object_key" in {c["name"] for c in inspector.get_columns("library_files")}
    assert {"student_click_count","language","source_url"} <= {c["name"] for c in inspector.get_columns("library_documents")}
    from pathlib import Path
    import json
    sources=json.loads((Path(__file__).resolve().parents[1]/"alembic"/"versions"/"library_subject_sources.json").read_text(encoding="utf-8"))
    linked=conn.execute(text("SELECT source_url, language, subject FROM library_documents WHERE storage_key LIKE 'curated-source/%' AND visible IS TRUE")).all()
    assert {tuple(row) for row in linked} == {(item["source_url"],item["language"],item["subject"]) for item in sources}
    assert not conn.execute(text("SELECT 1 FROM library_documents d JOIN library_files f ON f.document_id=d.id WHERE d.storage_key LIKE 'curated-source/%'")).first()
    assert "from_file" in {c["name"] for c in inspector.get_columns("weekly_challenges")}
    assert {"parent_link_id", "attempt_id", "graded_at", "next_attempt_at", "status"} <= {c["name"] for c in inspector.get_columns("parent_result_deliveries")}
    for name in tables | {"weekly_files"}:
        assert conn.execute(text("select relrowsecurity from pg_class where oid = to_regclass(:name)"),{"name":name}).scalar_one()
    print("Verified learning schema, migration head and RLS on disposable PostgreSQL")
