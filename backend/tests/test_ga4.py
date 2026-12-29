"""The statistics page turns Google's answers into figures, and names what is wrong when there are none."""
import json
from datetime import datetime, timezone

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

import ga4_service
from cache_service import cache_service
from settings_service import clean_setting


class Answer:
    def __init__(self, body, status=200):
        self.status_code, self.body, self.text = status, body, json.dumps(body)

    def json(self):
        return self.body


def report(*rows):
    return {"metadata": {"timeZone": "Europe/Rome"}, "rows": [
        {"dimensionValues": [{"value": name} for name in names], "metricValues": [{"value": str(value)} for value in values]}
        for names, values in rows]}


class Google:
    def __init__(self, status=200, error=None):
        self.asked, self.status, self.error = [], status, error or {}

    def post(self, url, json, timeout):
        self.asked.append((url, json))
        if self.status != 200:
            return Answer(self.error, self.status)
        if url.endswith("runRealtimeReport"):
            return Answer(report(([], [2])))
        return Answer({"reports": [report(([], [12, 5, 20, 80])), report((["20261229"], [3, 9]), (["20261227"], [1, 2])),
                                   report((["/homepage"], [40])), report((["Direct"], [11])), report()]})


@pytest.fixture
def google(monkeypatch):
    cache_service.clear()
    monkeypatch.setenv("GA4_PROPERTY_ID", "123")
    monkeypatch.setenv("GA4_SERVICE_ACCOUNT_JSON", "{}")

    def connect(**options):
        fake = Google(**options)
        monkeypatch.setattr(ga4_service, "_session", lambda: (fake, "123", "reader@example.com"))
        monkeypatch.setattr(ga4_service, "_today", lambda _: datetime(2026, 12, 29, 9, tzinfo=timezone.utc))
        return fake
    yield connect
    cache_service.clear()


def test_figures_and_empty_days(google):
    fake = google()
    data = ga4_service.get_ga4_summary("7d")
    assert (data["visitors"], data["new_visitors"], data["visits"], data["page_views"], data["now"]) == (12, 5, 20, 80, 2)
    assert [part["visitors"] for part in data["series"]] == [0, 0, 0, 0, 1, 0, 3]
    assert data["series"][-1]["start"].startswith("2026-12-29")
    assert data["pages"] == [{"path": "/homepage", "count": 40}]
    assert data["countries"] == []
    assert len(fake.asked[0][1]["requests"]) == 5  # Google's limit for one batch
    ga4_service.get_ga4_summary("7d")
    assert len(fake.asked) == 2  # the second look came from memory


def test_parts_use_the_names_google_uses():
    now = datetime(2027, 1, 2, 3, tzinfo=timezone.utc)
    names = {period: [name for name, _ in ga4_service._parts(period, now)] for period in ga4_service.PERIODS}
    assert names["1d"] == ["2027010200", "2027010201", "2027010202", "2027010203"]
    assert names["30d"][0] == "20261204" and len(names["30d"]) == 30
    assert names["90d"][-1] == "202653"  # 2 January 2027 is in week 53 of 2026
    assert names["1y"][-2:] == ["202612", "202701"]


@pytest.mark.parametrize("status, error, problem", [
    (403, {"error": {"details": [{"reason": "SERVICE_DISABLED"}]}}, "api_off"), (403, {}, "access"), (500, {}, "unavailable")])
def test_problems_are_named_and_not_remembered(google, status, error, problem):
    google(status=status, error=error)
    assert ga4_service.get_ga4_summary("7d") == {"problem": problem, "service_account": "reader@example.com"}
    google()
    assert ga4_service.get_ga4_summary("7d")["visitors"] == 12


def test_settings_that_cannot_work(monkeypatch, caplog):
    monkeypatch.delenv("GA4_PROPERTY_ID", raising=False)
    monkeypatch.setenv("GA4_SERVICE_ACCOUNT_JSON", '{"private_key": "do-not-log"')
    assert ga4_service.get_ga4_summary() == {"problem": "not_connected"}
    monkeypatch.setenv("GA4_PROPERTY_ID", "G-ABC")
    assert ga4_service.get_ga4_summary() == {"problem": "property"}
    monkeypatch.setenv("GA4_PROPERTY_ID", "123")
    assert ga4_service.get_ga4_summary() == {"problem": "key"}
    assert "do-not-log" not in caplog.text


def test_a_real_key_file_is_accepted(monkeypatch):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048).private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()).decode()
    monkeypatch.setenv("GA4_PROPERTY_ID", "123")
    monkeypatch.setenv("GA4_SERVICE_ACCOUNT_JSON", json.dumps({
        "type": "service_account", "client_email": "reader@example.com", "private_key": key,
        "token_uri": "https://oauth2.googleapis.com/token"}))
    assert ga4_service._session()[1:] == ("123", "reader@example.com")


def test_only_a_measurement_id_is_saved():
    assert clean_setting("google_analytics_id", " g-ab12cd34ef ") == "G-AB12CD34EF"
    assert clean_setting("google_analytics_id", "") == ""
    with pytest.raises(ValueError):
        clean_setting("google_analytics_id", "123456789")


def test_the_server_can_name_the_id(monkeypatch):
    import main
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from models import Base, SystemSettings
    from settings_service import SETTING_RULES
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    monkeypatch.setitem(SETTING_RULES, "google_analytics_id", ("analytics_id", "G-SERVER12"))
    with sessionmaker(bind=engine)() as db:
        assert main.get_site_info(db)["ga4_measurement_id"] == "G-SERVER12"
        db.add(SystemSettings(key="google_analytics_id", value="G-SAVED123"))
        db.commit()
        assert main.get_site_info(db)["ga4_measurement_id"] == "G-SAVED123"
