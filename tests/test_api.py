"""Flask API endpoint tests using app.test_client() for BriefReady.

Authored for Tharuna P (QA, Testing & Documentation, Team Yukthi_Minds).
"""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app import create_app


@pytest.fixture()
def client():
    test_app = create_app()
    test_app.config["TESTING"] = True
    with test_app.test_client() as test_client:
        yield test_client


def test_health_endpoint_returns_200(client) -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.get_json() == {"status": "ok", "app": "BriefReady"}


def test_analyze_endpoint_200_and_structure(client) -> None:
    resp = client.post(
        "/api/analyze",
        json={"raw_request": "Build a modern website quickly. Make it simple."},
    )
    assert resp.status_code == 200
    data = resp.get_json()
    for key in ("confirmed", "unclear", "missing", "citations", "checklist", "questions"):
        assert key in data, f"Missing key '{key}' in /api/analyze response"

    assert any(i["field"] == "Deliverable" and i["value"] == "Website" for i in data["confirmed"])
    assert {"modern", "quickly", "simple"}.issubset({i["term"].lower() for i in data["unclear"]})
    missing_fields = {i["field"]: i["value"] for i in data["missing"]}
    for required in ("Number of pages", "Content owner", "Exact deadline", "Acceptance criteria"):
        assert missing_fields.get(required) == "To be confirmed"


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"raw_request": ""},
        {"raw_request": "   \n\t  "},
        {"raw_request": 12345},
    ],
)
def test_analyze_endpoint_returns_400_on_invalid_input(client, payload) -> None:
    resp = client.post("/api/analyze", json=payload)
    assert resp.status_code == 400
    data = resp.get_json()
    assert data["error"] == "Bad Request"


def test_analyze_endpoint_returns_400_on_malformed_json(client) -> None:
    resp = client.post(
        "/api/analyze",
        data="{invalid json",
        content_type="application/json",
    )
    assert resp.status_code == 400


def test_generate_questions_endpoint_200_and_400(client) -> None:
    # Mode 1: from raw_request
    resp_raw = client.post(
        "/api/generate-questions",
        json={"raw_request": "Build a modern website quickly. Make it simple."},
    )
    assert resp_raw.status_code == 200
    data_raw = resp_raw.get_json()
    assert data_raw["count"] > 0
    assert len(data_raw["questions"]) == data_raw["count"]
    assert "priority_summary" in data_raw

    # Mode 2: from analysis payload
    analysis_resp = client.post(
        "/api/analyze",
        json={"raw_request": "Need an affordable site with few pages ASAP."},
    )
    analysis_payload = analysis_resp.get_json()
    resp_analysis = client.post(
        "/api/generate-questions",
        json={"analysis": analysis_payload},
    )
    assert resp_analysis.status_code == 200
    assert resp_analysis.get_json()["count"] > 0

    # Invalid payload -> 400
    resp_bad = client.post("/api/generate-questions", json={})
    assert resp_bad.status_code == 400


def test_save_brief_endpoint_200_and_400(client) -> None:
    # Valid save using raw_request and user overrides
    resp = client.post(
        "/api/save-brief",
        json={
            "raw_request": "Build a modern website quickly. Make it simple.",
            "title": "Modern Website Draft Brief",
            "notes": "Verified by pytest API suite",
        },
    )
    assert resp.status_code == 200
    data = resp.get_json()
    assert data["brief_id"].startswith("BR-")
    assert data["saved_in"] == "flask_session"
    assert data["summary"]["title"] == "Modern Website Draft Brief"
    assert data["brief"]["notes"] == "Verified by pytest API suite"

    # Invalid save -> 400
    resp_empty = client.post("/api/save-brief", json={})
    assert resp_empty.status_code == 400
    resp_blank_raw = client.post("/api/save-brief", json={"raw_request": "   "})
    assert resp_blank_raw.status_code == 400


def test_demo_session_login_session_logout_flow(client) -> None:
    login = client.post(
        "/api/login",
        json={"username": "tharuna", "password": "demo-password"},
    )
    assert login.status_code == 200
    login_data = login.get_json()
    assert login_data["authenticated"] is True
    assert login_data["demo_mode"] is True
    assert "demo-password" not in str(login_data)

    save = client.post(
        "/api/save-brief",
        json={"raw_request": "Build a landing page quickly."},
    )
    assert save.status_code == 200

    sess = client.get("/api/session")
    assert sess.status_code == 200
    sess_data = sess.get_json()
    assert sess_data["authenticated"] is True
    assert sess_data["saved_briefs_count"] == 1

    logout = client.post("/api/logout", json={})
    assert logout.status_code == 200
    assert logout.get_json()["authenticated"] is False

    sess_after = client.get("/api/session")
    assert sess_after.get_json()["authenticated"] is False
    assert sess_after.get_json()["saved_briefs_count"] == 0


def test_404_and_405_json_error_handlers(client) -> None:
    resp_404 = client.get("/api/nonexistent-endpoint")
    assert resp_404.status_code == 404
    assert resp_404.get_json()["error"] == "Not Found"

    resp_405 = client.get("/api/analyze")
    assert resp_405.status_code == 405
    assert resp_405.get_json()["error"] == "Method Not Allowed"
