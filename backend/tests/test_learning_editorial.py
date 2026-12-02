"""Validation tests for academic planning and editorial guides."""
from datetime import datetime, timezone, timedelta
import pytest
from pydantic import ValidationError
from learning import LessonInput, EventInput
from catalog_routes import EditorialForm

def test_lesson_must_end_after_start():
    now = datetime.now(timezone.utc)
    with pytest.raises(ValidationError):
        LessonInput(title="Test", starts_at=now, ends_at=now)
    assert LessonInput(title="Test", starts_at=now, ends_at=now+timedelta(hours=1)).published is False

def test_editorial_links_reject_unsafe_scheme():
    with pytest.raises(ValidationError):
        EditorialForm(organizers=[("Org", "javascript:alert(1)")])
    assert EditorialForm(roadmap=[("Faza I","Nëntor","Shkolla")]).roadmap[0][0] == "Faza I"

def test_lesson_links_reject_unsafe_scheme():
    now = datetime.now(timezone.utc)
    with pytest.raises(ValidationError):
        LessonInput(title="Test", starts_at=now, ends_at=now+timedelta(hours=1), resource_url="javascript:alert(1)")
