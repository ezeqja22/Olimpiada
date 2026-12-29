"""Read-only Google Analytics figures for the statistics page, read with a dedicated service account.

The server needs GA4_PROPERTY_ID (a number) and GA4_SERVICE_ACCOUNT_JSON (the whole key file).
"""
import json
import logging
import os
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from cache_service import cache_service

logger = logging.getLogger(__name__)
API = "https://analyticsdata.googleapis.com/v1beta/properties/"
SCOPE = "https://www.googleapis.com/auth/analytics.readonly"
TOTALS = {"visitors": "activeUsers", "new_visitors": "newUsers", "visits": "sessions", "page_views": "screenPageViews"}
# Days in the period and the Google dimension that splits it. "1d" is today, hour by hour.
PERIODS = {"1d": (1, "dateHour"), "7d": (7, "date"), "30d": (30, "date"), "90d": (91, "isoYearIsoWeek"), "1y": (365, "yearMonth")}
CACHE_SECONDS = 300


class AnalyticsProblem(Exception):
    """Why there are no figures, as a word the page can explain. It never carries Google's answer."""


def _session():
    """A signed connection to Google, the property number and the address of the service account."""
    property_id = os.getenv("GA4_PROPERTY_ID", "").strip()
    if not property_id.isdigit():
        raise AnalyticsProblem("property")
    try:
        from google.auth.transport.requests import AuthorizedSession
        from google.oauth2 import service_account
        info = json.loads(os.getenv("GA4_SERVICE_ACCOUNT_JSON", ""))
        credentials = service_account.Credentials.from_service_account_info(info, scopes=[SCOPE])
    except Exception:
        # The error could quote part of the key, so only the fact is logged.
        logger.error("GA4_SERVICE_ACCOUNT_JSON is not a valid service account key")
        raise AnalyticsProblem("key") from None
    return AuthorizedSession(credentials), property_id, credentials.service_account_email


def _ask(session, property_id, method, body):
    from google.auth.exceptions import RefreshError
    try:
        response = session.post(f"{API}{property_id}:{method}", json=body, timeout=15)
    except RefreshError:
        logger.error("Google refused the Analytics service account key")
        raise AnalyticsProblem("key") from None
    except Exception as error:
        logger.error("Google Analytics could not be reached: %s", type(error).__name__)
        raise AnalyticsProblem("unavailable") from None
    if response.status_code == 200:
        return response.json()
    logger.error("Google Analytics answered %s to %s", response.status_code, method)
    if response.status_code == 403:
        raise AnalyticsProblem("api_off" if "SERVICE_DISABLED" in response.text else "access")
    raise AnalyticsProblem("unavailable")


def _rows(report):
    return [([value["value"] for value in row.get("dimensionValues", [])],
             [int(value["value"]) for value in row.get("metricValues", [])]) for row in report.get("rows", [])]


def _today(report):
    """The current date and hour where the property counts its days."""
    try:
        return datetime.now(ZoneInfo(report["metadata"]["timeZone"]))
    except Exception:
        return datetime.now(timezone.utc)


def _parts(period, now):
    """Google's name and the start of every part of the period, oldest first. Google leaves out the empty ones."""
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    if period == "1d":
        return [(f"{today:%Y%m%d}{hour:02}", today.replace(hour=hour).isoformat()) for hour in range(now.hour + 1)]
    first = today - timedelta(days=PERIODS[period][0] - 1)
    days = [first + timedelta(days=day) for day in range(PERIODS[period][0])]
    names = {}
    for day in days:
        if period == "90d":
            year, week, _ = day.isocalendar()
            names.setdefault(f"{year}{week:02}", day)
        elif period == "1y":
            names.setdefault(f"{day:%Y%m}", day)
        else:
            names[f"{day:%Y%m%d}"] = day
    return [(name, start.isoformat()) for name, start in names.items()]


def _series(report, period, now):
    counted = {names[0]: values for names, values in _rows(report)}
    return [{"start": start, "visitors": counted.get(name, [0, 0])[0], "page_views": counted.get(name, [0, 0])[1]}
            for name, start in _parts(period, now)]


def _top(report, name):
    return [{name: names[0], "count": values[0]} for names, values in _rows(report)]


def _read(period):
    session, property_id, address = _session()
    try:
        days, split = PERIODS[period]
        dates = [{"startDate": f"{days - 1}daysAgo" if days > 1 else "today", "endDate": "today"}]

        def report(metrics, dimension=None, limit=None):
            body = {"dateRanges": dates, "metrics": [{"name": metric} for metric in metrics]}
            if dimension:
                body["dimensions"] = [{"name": dimension}]
            if limit:
                body.update(limit=limit, orderBys=[{"metric": {"metricName": metrics[0]}, "desc": True}])
            return body

        totals, series, pages, sources, countries = _ask(session, property_id, "batchRunReports", {"requests": [
            report(list(TOTALS.values())),
            report(["activeUsers", "screenPageViews"], split),
            report(["screenPageViews"], "pagePath", 10),
            report(["sessions"], "sessionDefaultChannelGroup", 8),
            report(["activeUsers"], "country", 8),
        ]})["reports"]
        live = _ask(session, property_id, "runRealtimeReport", {"metrics": [{"name": "activeUsers"}]})
    except AnalyticsProblem as problem:
        return {"problem": str(problem), "service_account": address}
    counts = (_rows(totals) or [([], [0] * len(TOTALS))])[0][1]
    return {
        **dict(zip(TOTALS, counts)),
        "now": (_rows(live) or [([], [0])])[0][1][0],
        "series": _series(series, period, _today(series)),
        "pages": _top(pages, "path"), "sources": _top(sources, "source"), "countries": _top(countries, "country"),
    }


def get_ga4_summary(period="7d"):
    """Visits in the period. Without figures the answer names the `problem` instead."""
    if not os.getenv("GA4_PROPERTY_ID", "").strip() or not os.getenv("GA4_SERVICE_ACCOUNT_JSON", "").strip():
        return {"problem": "not_connected"}
    key = f"ga4:{os.environ['GA4_PROPERTY_ID'].strip()}:{period}"
    found = cache_service.get(key)
    if found is None:
        try:
            found = _read(period)
        except AnalyticsProblem as problem:
            return {"problem": str(problem)}
        if "problem" not in found:
            cache_service.set(key, found, CACHE_SECONDS)
    return found
