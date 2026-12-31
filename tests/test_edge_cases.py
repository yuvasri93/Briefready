"""Edge-case tests for the BriefReady rule-based analyzer.

Authored for Tharuna P (QA, Testing & Documentation, Team Yukthi_Minds).
"""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.analyzer import analyze_request
from backend.citations import verify_citation


def test_empty_input_raises_value_error() -> None:
    with pytest.raises(ValueError):
        analyze_request("")


@pytest.mark.parametrize("blank_text", [" ", "   ", "\n\t\r\n  "])
def test_whitespace_only_input_raises_value_error(blank_text: str) -> None:
    with pytest.raises(ValueError):
        analyze_request(blank_text)


def test_very_long_input_over_5000_chars() -> None:
    filler = (
        "We need consistent brand messaging across sections and clear typography "
        "for stakeholders reviewing the draft. "
    )
    long_request = (
        "Build a modern website for startups with 5 pages. "
        + (filler * 60)
        + "Launch by 2026-08-20. Content owner: Priya will provide the copy."
    )
    assert len(long_request) > 5000

    result = analyze_request(long_request)
    assert "Website" in result["deliverables"]
    assert any(item["term"].lower() == "modern" for item in result["unclear"])
    assert result["summary"]["confirmed_count"] >= 3
    for citation in result["citations"]:
        assert verify_citation(long_request, citation)


def test_multiple_deliverables_and_exclusion_context() -> None:
    request_text = (
        "Build a landing page, a mobile app, and a blog. "
        "Do not build a chatbot. Also prepare a pitch deck."
    )
    result = analyze_request(request_text)

    deliverables = set(result["deliverables"])
    assert "Landing Page" in deliverables
    assert "Mobile App" in deliverables
    assert "Blog" in deliverables
    assert "Presentation / Deck" in deliverables
    assert "Chatbot" not in deliverables

    excluded_values = {item["value"] for item in result["excluded"]}
    assert "Chatbot" in excluded_values

    for citation in result["citations"]:
        assert verify_citation(request_text, citation)


def test_clearly_specified_request_has_minimal_missing_fields() -> None:
    detailed_request = (
        "Build a website with 5 pages and a contact form for small businesses. "
        "Sarah will provide the content. "
        "Launch deadline is 2026-07-15. "
        "Budget is $2,000. "
        "Acceptance criteria: contact form sends email notifications and loads cleanly on desktop and mobile. "
        "Brand reference: #1a2b3c like example.com."
    )
    result = analyze_request(detailed_request)

    missing_fields = {item["field"] for item in result["missing"]}
    for resolved_field in (
        "Number of pages",
        "Content owner",
        "Exact deadline",
        "Acceptance criteria",
        "Budget",
        "Target audience",
        "Design references",
    ):
        assert resolved_field not in missing_fields, f"{resolved_field} should be resolved, got missing={missing_fields}"

    assert result["summary"]["high_priority_missing_count"] == 0
    assert result["summary"]["readiness_score"] >= 75
    assert result["summary"]["status_label"] == "Ready for Kickoff"


def test_mixed_and_ambiguous_deadlines_stay_to_be_confirmed() -> None:
    ambiguous_request = (
        "Need a website with few pages ASAP, maybe launch soon or within 2 weeks, "
        "and add extra reports later, etc."
    )
    result = analyze_request(ambiguous_request)

    unclear_terms = {str(item["term"]).lower() for item in result["unclear"]}
    assert "few pages" in unclear_terms
    assert "asap" in unclear_terms
    assert "soon" in unclear_terms
    assert "later" in unclear_terms
    assert "etc" in unclear_terms

    # Duration ('within 2 weeks') is recorded, yet Exact deadline must still be To be confirmed.
    confirmed_fields = {item["field"] for item in result["confirmed"]}
    assert "Timeline" in confirmed_fields

    missing_map = {item["field"]: item["value"] for item in result["missing"]}
    assert missing_map["Number of pages"] == "To be confirmed"
    assert missing_map["Exact deadline"] == "To be confirmed"

    for citation in result["citations"]:
        assert verify_citation(ambiguous_request, citation)
