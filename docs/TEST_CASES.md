# BriefReady — Test Matrix (`TEST_CASES.md`)

**Project:** BRIEFREADY — *From Chaos to Clarity.*  
**Team:** Yukthi_Minds (CodeOfDuty Hackathon Round 2)  
**QA Lead:** Tharuna P (Testing & Documentation)

This matrix covers both **automated `pytest` tests** (`tests/`) and **manual end-to-end QA checks** to run once `frontend/` is merged.

---

## Automated Test Matrix (`pytest`)

| ID | Category | Test Location | Input / Action | Expected Result | Status |
|---|---|---|---|---|---|
| TC-A01 | Core Extraction | `tests/test_analyzer.py::test_confirmed_deliverable_website` | `"Build a modern website quickly. Make it simple."` | `confirmed` contains `Deliverable: Website` with exact quote `"website"`; `"Website"` in `deliverables` | Automated |
| TC-A02 | Vague-Term Detection | `tests/test_analyzer.py::test_unclear_terms_flagged` | `"Build a modern website quickly. Make it simple."` | `unclear` flags `"modern"`, `"quickly"`, and `"simple"` with status `"Unclear"` and non-empty reason | Automated |
| TC-A03 | Missing Fields | `tests/test_analyzer.py::test_missing_core_fields_marked_to_be_confirmed` | `"Build a modern website quickly. Make it simple."` | `missing` includes `Number of pages`, `Content owner`, `Exact deadline`, `Acceptance criteria`, all valued `"To be confirmed"` | Automated |
| TC-A04 | Citation Integrity | `tests/test_analyzer.py::test_citations_match_exact_substrings` | `"Build a modern website quickly. Make it simple."` | Every citation satisfies `raw_text[start:end] == quote` with accurate `context` and `line` | Automated |
| TC-A05 | Questions & Checklist | `tests/test_analyzer.py::test_questions_and_checklist_are_generated_and_prioritised` | `"Build a modern website quickly. Make it simple."` | Questions sorted by `priority_rank`; checklist has confirmed + missing entries; disclaimer references `"To be confirmed"` | Automated |
| TC-E01 | Empty Input | `tests/test_edge_cases.py::test_empty_input_raises_value_error` | `""` | Raises `ValueError` | Automated |
| TC-E02 | Whitespace Input | `tests/test_edge_cases.py::test_whitespace_only_input_raises_value_error` | `" "`, `"   "`, `"\n\t\r\n  "` | Raises `ValueError` | Automated |
| TC-E03 | Long Input (5,000+ chars) | `tests/test_edge_cases.py::test_very_long_input_over_5000_chars` | Request > 5,000 chars with filler + explicit date/owner | Completes cleanly, extracts `Website` and `"modern"`, all citations verified | Automated |
| TC-E04 | Multiple Deliverables & Exclusion | `tests/test_edge_cases.py::test_multiple_deliverables_and_exclusion_context` | Landing page, mobile app, blog, pitch deck, `"Do not build a chatbot."` | Four deliverables confirmed; `Chatbot` placed in `excluded`, not `confirmed` | Automated |
| TC-E05 | Clearly Specified Request | `tests/test_edge_cases.py::test_clearly_specified_request_has_minimal_missing_fields` | Request with pages, owner, ISO date, budget, acceptance criteria, audience, reference | High-priority missing count is `0`; readiness score ≥ 75 (`Ready for Kickoff`) | Automated |
| TC-E06 | Mixed / Ambiguous Deadlines | `tests/test_edge_cases.py::test_mixed_and_ambiguous_deadlines_stay_to_be_confirmed` | `"few pages ASAP, maybe launch soon or within 2 weeks, ... later, etc."` | Flags vague terms; records `Timeline`; keeps `Number of pages` and `Exact deadline` as `"To be confirmed"` | Automated |
| TC-API01 | Health Check | `tests/test_api.py::test_health_endpoint_returns_200` | `GET /api/health` | `200 OK` with `{"status": "ok", "app": "BriefReady"}` | Automated |
| TC-API02 | Analyze Valid | `tests/test_api.py::test_analyze_endpoint_200_and_structure` | `POST /api/analyze` valid JSON | `200 OK` with `confirmed`, `unclear`, `missing`, `citations`, `checklist`, `questions` | Automated |
| TC-API03 | Analyze Invalid | `tests/test_api.py::test_analyze_endpoint_returns_400_on_invalid_input` | `{}`, blank, whitespace, non-string | `400 Bad Request` JSON | Automated |
| TC-API04 | Malformed JSON | `tests/test_api.py::test_analyze_endpoint_returns_400_on_malformed_json` | `"{invalid json"` | `400 Bad Request` JSON | Automated |
| TC-API05 | Generate Questions | `tests/test_api.py::test_generate_questions_endpoint_200_and_400` | `raw_request`, `analysis`, and `{}` | `200 OK` for valid inputs; `400` for empty payload | Automated |
| TC-API06 | Save Brief | `tests/test_api.py::test_save_brief_endpoint_200_and_400` | Valid brief overrides, `{}`, blank `raw_request` | `200 OK` returning `brief_id` (`BR-...`) & `summary`; `400` for invalid inputs | Automated |
| TC-API07 | Demo Auth Lifecycle | `tests/test_api.py::test_demo_session_login_session_logout_flow` | `login` → `save-brief` → `session` → `logout` → `session` | Demo flag set, password never echoed, count increments to `1` then resets to `0` | Automated |
| TC-API08 | HTTP Error Handlers | `tests/test_api.py::test_404_and_405_json_error_handlers` | `GET /api/nonexistent-endpoint`, `GET /api/analyze` | `404 Not Found` and `405 Method Not Allowed` JSON responses | Automated |

---

## Manual QA Matrix (UI, UX & Integration)

Run these checks once `frontend/` is merged with the Flask backend.

| ID | Area | Scenario / Steps | Expected Result | Status |
|---|---|---|---|---|
| TC-M01 | Valid Request Flow | Paste `"Build a modern website quickly. Make it simple."` and click Analyze | UI renders Confirmed (`Website`), Unclear (`modern`, `quickly`, `simple`), Missing (all `"To be confirmed"`), exact quotes, editable checklist, and prioritised questions | Pending Frontend |
| TC-M02 | Empty / Whitespace Input | Submit empty textarea or spaces only | Inline validation warning shown; no unhandled JS error; API returns `400` if bypassed | Pending Frontend |
| TC-M03 | Very Long Input | Paste 5,000+ character messy email thread | Loading state finishes promptly; scrollable results panel; no horizontal overflow | Pending Frontend |
| TC-M04 | Multiple Requirements | Paste brief with website + mobile app + logo + explicit exclusions | All confirmed deliverables appear cleanly; excluded items separated from confirmed scope | Pending Frontend |
| TC-M05 | Vague / Missing Clarity | Paste `"Need something nice, cheap, and user-friendly soon, etc."` | Highlights vague phrases with citations; shows polite prioritised clarification questions; never invents budget or date | Pending Frontend |
| TC-M06 | Bad API Request Handling | Send malformed JSON or oversized body via curl/DevTools | Clean JSON `400` error shown gracefully; app does not crash or leak stack traces | Manual |
| TC-M07 | Mobile Layout (375×812 & 390×844) | Open app in browser DevTools mobile viewport | Single-column readable cards, accessible buttons (≥ 44px tap target), no clipped text or horizontal scroll | Pending Frontend |
| TC-M08 | Copy Follow-Up Questions | Click **Copy Questions** button | Copies polite numbered `follow_up_message` to clipboard; visual confirmation toast displayed | Pending Frontend |
| TC-M09 | Export / Print to PDF | Trigger **Export / Print Brief** (`window.print()`) | Clean print stylesheet: title, deliverables, confirmed/unclear/missing sections, checklist, and questions fit neatly with no nav clutter | Pending Frontend |
| TC-M10 | Demo Login / Logout Flow | Log in via Demo Sign-In, save an edited brief, refresh, check session, log out | Explicitly labelled **Demo Mode**; saved brief count persists during session; logout clears session state and resets count to `0` | Pending Frontend |
| TC-M11 | Fallback Mode (No Frontend) | Start `python app.py` without `frontend/` and open `/` | Returns `200 OK` JSON listing active API endpoints (no `TemplateNotFound` crash) | Verified |

---

## How to Run Automated Tests

```bash
pip install -r requirements.txt
python -m pytest -v
```

To run a single test file:

```bash
python -m pytest tests/test_analyzer.py -v
```
