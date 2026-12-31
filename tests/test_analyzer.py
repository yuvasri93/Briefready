"""Core analyzer and citation accuracy tests for BriefReady.

Authored for Tharuna P (QA, Testing & Documentation, Team Yukthi_Minds).
"""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.analyzer import analyze_request
from backend.citations import verify_citation

SAMPLE_REQUEST = "Build a modern website quickly. Make it simple."


def test_confirmed_deliverable_website() -> None:
    result = analyze_request(SAMPLE_REQUEST)
    confirmed = result["confirmed"]

    website_items = [
        item
        for item in confirmed
        if item.get("field") == "Deliverable" and item.get("value") == "Website"
    ]
    assert website_items, f"Expected confirmed Deliverable: Website, got {confirmed}"
    assert website_items[0]["quote"].lower() == "website"
    assert website_items[0]["status"] == "Confirmed"
    assert "Website" in result["deliverables"]


def test_unclear_terms_flagged() -> None:
    result = analyze_request(SAMPLE_REQUEST)
    unclear = result["unclear"]
    unclear_terms = {str(item["term"]).lower() for item in unclear}

    for term in ("modern", "quickly", "simple"):
        assert term in unclear_terms, f"Expected vague term '{term}' in {unclear_terms}"

    for item in unclear:
        assert item["status"] == "Unclear"
        assert item["reason"]


def test_missing_core_fields_marked_to_be_confirmed() -> None:
    result = analyze_request(SAMPLE_REQUEST)
    missing = {str(item["field"]).lower(): item for item in result["missing"]}

    required_missing = (
        "number of pages",
        "content owner",
        "exact deadline",
        "acceptance criteria",
    )
    for field_name in required_missing:
        assert field_name in missing, f"Missing expected gap '{field_name}' in {list(missing.keys())}"
        assert missing[field_name]["value"] == "To be confirmed"
        assert missing[field_name]["status"] == "Missing"


def test_citations_match_exact_substrings() -> None:
    result = analyze_request(SAMPLE_REQUEST)
    citations = result["citations"]

    assert citations, "Expected at least one citation entry"
    for citation in citations:
        assert verify_citation(SAMPLE_REQUEST, citation), f"Citation mismatch: {citation}"
        start = citation["start"]
        end = citation["end"]
        assert SAMPLE_REQUEST[start:end] == citation["quote"]
        assert citation["context"] in SAMPLE_REQUEST
        assert citation["line"] == 1


def test_questions_and_checklist_are_generated_and_prioritised() -> None:
    result = analyze_request(SAMPLE_REQUEST)
    questions = result["questions"]
    checklist = result["checklist"]

    assert questions, "Expected prioritised clarification questions"
    ranks = [q["priority_rank"] for q in questions]
    assert ranks == sorted(ranks), f"Questions are not sorted by priority rank: {ranks}"

    assert checklist, "Expected editable checklist items"
    assert any(item["completed"] is True and item["status"] == "Confirmed" for item in checklist)
    assert any(item["completed"] is False and item["status"] == "Missing" for item in checklist)
    assert "To be confirmed" in result["disclaimer"]
