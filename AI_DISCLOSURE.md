# AI & Tooling Disclosure — BriefReady

**Project:** BRIEFREADY — *From Chaos to Clarity.*  
**Event:** CodeOfDuty Hackathon Round 2  
**Team:** Yukthi_Minds — Yuvasri A (Team Lead, Backend & Core Logic), Samvarthika C (Frontend & UI/UX), Tharuna P (QA, Testing & Documentation)

This disclosure transparently documents all libraries, AI tools, responsible design safeguards, and human review practices used in building BriefReady.

---

## 1. Runtime Architecture: Zero External AI APIs

BriefReady's **running application** does **not** call any external LLM or AI API (no OpenAI, Gemini API, Anthropic, etc.). All request parsing, deliverable extraction, vague-term detection, citation tracking, clarification question generation, and brief assembly are executed locally by a **deterministic, pure Python rule-based engine** inside `backend/`.

---

## 2. Libraries & Frameworks Used

| Tool / Library | Purpose | License / Type |
|---|---|---|
| **Python 3.10+** | Core backend language & rule-based engine | Open Source (PSF) |
| **Flask** (`>=3.0.0`) | HTTP web server, JSON APIs, session cookie handling | Open Source (BSD-3-Clause) |
| **Werkzeug** *(via Flask)* | Safe password hashing verification (`check_password_hash`) | Open Source (BSD-3-Clause) |
| **HTML5 / CSS3 / Vanilla JS** | Responsive frontend UI *(no Node.js / React runtime)* | Open Web Standards |
| **pytest** (`>=8.0.0`) | Automated unit, edge-case, and Flask API testing | Open Source (MIT) |

---

## 3. AI-Assisted Development & Presentation Tools Used

The team used the following AI tools strictly during **development, scaffolding, review, and presentation preparation** (not in the live product runtime):

| AI Tool | How It Was Used | Human Verification |
|---|---|---|
| **Gemini** | Brainstorming vague-term categories, client-friendly question wording, and architecture edge cases | Rules, wording, and outputs were edited and tested deterministically against sample briefs |
| **Antigravity** | Assisting with scaffolding/drafting Python/Flask backend modules, `pytest` suites, and documentation formatting | Every file was reviewed for scope, security, citation accuracy, and strict rule-based behavior |
| **SlidesAI** | Assisting with layout and drafting structure for the hackathon pitch presentation | All technical claims, metrics, and screenshots were verified by the team before submission |

---

## 4. Responsible Design Safeguards

1. **No Fabricated Requirements:** BriefReady never invents deadlines, budgets, page counts, content owners, or acceptance criteria.
2. **Explicit `"To be confirmed"` Defaults:** Every missing required detail is explicitly marked `"To be confirmed"` and converted into a polite clarification question.
3. **Verbatim Citation Tracking:** Every extracted fact and flagged vague phrase records exact `[start:end]` character offsets in the original client request, verified by `verify_citation()` so quotes cannot drift or be hallucinated.
4. **Session-First Privacy:** Submitted client requests and saved briefs are kept strictly inside the active Flask session (signed HttpOnly cookie metadata + process-memory session store). No permanent database or third-party cloud storage is used by default, and logging out clears session data immediately.
5. **Explicit Demo Mode Authentication:** `/api/login`, `/api/logout`, and `/api/session` are clearly labelled `demo_mode: true`. Passwords are never stored in plaintext (neither in source code, session cookies, nor responses). Optional environment-configured password verification uses Werkzeug's `check_password_hash`.
6. **Transparent Output Disclaimer:** Both analysis results and final briefs carry a disclaimer explaining that outputs come from BriefReady's deterministic rule-based engine and unresolved items remain `"To be confirmed"`.

---

## 5. Team Yukthi_Minds Review Confirmation

By submitting this project to CodeOfDuty Hackathon Round 2, Team Yukthi_Minds confirms that:

- All team members understand the architecture, logic, and limitations of the submitted codebase.
- Automated tests (`tests/test_analyzer.py`, `tests/test_edge_cases.py`, `tests/test_api.py`) and manual QA cases (`docs/TEST_CASES.md`) were reviewed to validate core accuracy, edge cases, citation fidelity, and API error handling.
- No proprietary secrets, real client data, or plaintext credentials are committed to the repository.

| Team Member | Role | Sign-Off |
|---|---|---|
| **Yuvasri A** | Team Lead — Backend & Core Logic | Reviewed & Approved |
| **Samvarthika C** | Frontend & UI/UX | Reviewed & Approved |
| **Tharuna P** | QA, Testing & Documentation | Reviewed & Approved |
