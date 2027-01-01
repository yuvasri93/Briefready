# BRIEFREADY — *From Chaos to Clarity.*

**CodeOfDuty Hackathon Round 2**  
Built by **Team Yukthi_Minds**

## Live Demo
**[https://briefready-yf9x.onrender.com](https://briefready-yf9x.onrender.com)**

*(Hosted on Render Free Tier — please allow ~30–50 seconds for initial wake-up if the service has been idle.)*


BriefReady turns messy, ambiguous client messages into structured, citation-backed project briefs using a **deterministic, pure Python rule-based engine** — with **no external AI APIs**, **no fabricated requirements**, and **session-first privacy**. Unresolved details are always clearly labeled **`"To be confirmed"`**.

---
### Team Roles
- **Yuvasri A** (`yuvasri93`) — Team Lead, Backend & Core Logic (`app.py`, `backend/`, deployment)
- **Samvarthika C** (`samvarthika710`) — Frontend & UI/UX (`frontend/`, theme toggle, client-side workflows)
- **Tharuna P** (`tharunapalanisamy21-png`) — QA, Testing & Documentation (`tests/`, `docs/TEST_CASES.md`, `AI_DISCLOSURE.md`)

## Key Features

- **Rule-Based Extraction:** Detects deliverables, explicit counts, exact calendar dates, numeric timelines, budgets, content owners, acceptance criteria, target audiences, features, tech stacks, and explicit exclusions.
- **Vague-Term Detection:** Flags subjective/ambiguous wording such as `"modern"`, `"quickly"`, `"simple"`, `"ASAP"`, `"clean"`, `"nice"`, `"soon"`, `"affordable"`, `"user-friendly"`, `"few pages"`, `"later"`, and `"etc"`.
- **Verbatim Citation Tracking:** Every confirmed item, exclusion, and unclear term anchors to exact `[start:end]` character spans from the original client text.
- **Prioritised Clarification Questions:** Generates polite, copy-ready client questions ranked `high`, `medium`, and `low` from missing and unclear items.
- **Editable Final Brief & Checklist:** Builds a structured brief (`title`, `deliverables`, `confirmed`/`unclear`/`missing` sections, editable checklist, and follow-up message) saved in Flask's session (no permanent database storage).
- **Explicit Demo Mode Auth:** Session-based demo login/logout (`/api/login`, `/api/logout`, `/api/session`) that never stores plaintext passwords.

-----

## Tech Stack

| Layer | Technology |
|---|---|
| Backend | Python 3.10+, Flask 3.x |
| Analysis Engine | Pure Python deterministic rule-based NLP (`re`, character-span tracking) |
| Frontend *(Team branch)* | HTML5, CSS3, Vanilla JavaScript (served from `frontend/`) |
| Testing | `pytest` + Flask `app.test_client()` |
| Session & Privacy | Flask signed HttpOnly cookie + session-scoped in-memory brief store |

---

## Folder Structure & Team Ownership

| Path | Owner | Responsibility |
|---|---|---|
| `app.py`, `requirements.txt`, `.gitignore` | **Yuvasri A** (Team Lead — Backend & Core Logic) | Flask server, API endpoints, demo session auth, error handling, graceful frontend fallback |
| `backend/__init__.py` | **Yuvasri A** | Package exports |
| `backend/citations.py` | **Yuvasri A** | Exact character-span/phrase citation tracker & verifier |
| `backend/extraction.py` | **Yuvasri A** | Context-aware extraction & vague-term detection |
| `backend/analyzer.py` | **Yuvasri A** | Combines extraction + citations into Confirmed, Excluded, Unclear, and Missing |
| `backend/question_generator.py` | **Yuvasri A** | Prioritised polite clarification question generator |
| `backend/brief_builder.py` | **Yuvasri A** | Structured final brief & editable checklist builder |
| `frontend/` *(merged separately)* | **Samvarthika C** (Frontend & UI/UX) | Responsive UI, intake editor, citation highlights, editable brief, copy/print PDF export |
| `tests/test_analyzer.py` | **Tharuna P** (QA, Testing & Documentation) | Core analyzer, missing-fields, and citation integrity tests |
| `tests/test_edge_cases.py` | **Tharuna P** | Empty/whitespace/long/multi-deliverable/detailed/ambiguous-deadline tests |
| `tests/test_api.py` | **Tharuna P** | Flask `test_client()` API & error-handler tests |
| `docs/TEST_CASES.md` | **Tharuna P** | Automated + manual QA test matrix |
| `README.md`, `AI_DISCLOSURE.md` | **Tharuna P** | Setup guide, API contract, PR workflow, and responsible AI disclosure |

-----

## Quick Start / Setup

1. **Clone the repository**
   ```bash
   git clone https://github.com/yuvasri93/Briefready.git
   cd Briefready
   ```

2. **Create and activate a virtual environment** *(recommended)*
   ```bash
   python -m venv .venv
   # Windows (PowerShell)
   .venv\Scripts\Activate.ps1
   # macOS / Linux
   source .venv/bin/activate
   ```

3. **Install dependencies**
   ```bash
   pip install -r requirements.txt
   ```

4. **Run the Flask server**
   ```bash
   python app.py
   ```
   The server starts at `http://127.0.0.1:5000`. If `frontend/` is not merged yet, `GET /` returns a graceful JSON overview listing active API endpoints.

### Optional Environment Variables

| Variable | Default | Purpose |
|---|---|---|
| `SECRET_KEY` | Random per startup | Signs Flask session cookies |
| `HOST` | `127.0.0.1` | Bind host |
| `PORT` | `5000` | Server port |
| `FLASK_DEBUG` | `false` | Enable Flask debug mode locally |
| `BRIEFREADY_DEMO_PASSWORD_HASH` | *(unset)* | Optional Werkzeug password hash verified via `check_password_hash` on `/api/login` |

-----

## API Contract

All API endpoints accept and return JSON (`Content-Type: application/json`). Malformed/empty JSON returns `400`, unknown routes return `404`, and unsupported HTTP methods return `405`.

### `GET /api/health`
Health check.
- **200:** `{"status": "ok", "app": "BriefReady"}`

### `POST /api/analyze`
Analyzes a raw client request.
- **Body:** `{"raw_request": "Build a modern website quickly. Make it simple."}`
- **200:** Structured JSON with `confirmed`, `excluded`, `unclear`, `missing`, `citations`, `checklist`, `questions`, `follow_up_message`, `deliverables`, `summary`, and `disclaimer`.
- **400:** Missing, empty, whitespace-only, non-string, oversized (> 50,000 chars), or malformed JSON.

### `POST /api/generate-questions`
Generates prioritised, polite client clarification questions.
- **Body:** Either `{"raw_request": "..."}`, `{"analysis": {...}}`, or `{"unclear": [...], "missing": [...]}`.
- **200:** `{"questions": [...], "count": 9, "priority_summary": {"high": 4, "medium": 4, "low": 1}, "follow_up_message": "..."}`
- **400:** Missing or invalid fields.

### `POST /api/save-brief`
Saves an edited brief in the current Flask session (no permanent DB storage).
- **Body:** `raw_request` or `analysis` or edited section fields (`title`, `deliverables`, `confirmed`, `unclear`, `missing`, `checklist`, `questions`, `notes`).
- **200:** `{"brief_id": "BR-XXXXXXXX", "summary": {...}, "saved_in": "flask_session", "demo_mode": true, "brief": {...}}`
- **400:** Empty or invalid payload.

### Demo Session Auth Endpoints
- **`POST /api/login`** — Body: `{"username": "name", "password": "min-4-chars"}`. Explicitly labelled `demo_mode: true`. Regenerates session and never stores passwords.
- **`GET /api/session`** — Returns authentication status, `demo_mode`, `user`, `saved_briefs_count`, and compact `saved_briefs` summaries.
- **`POST /api/logout`** — Clears Flask session and removes session-scoped briefs from memory.

-----

## Running Tests (`pytest`)

Run the full automated test suite from the repo root:

```bash
python -m pytest -v
```

Run an individual module:

```bash
python -m pytest tests/test_analyzer.py -v
python -m pytest tests/test_edge_cases.py -v
python -m pytest tests/test_api.py -v
```

See [docs/TEST_CASES.md](docs/TEST_CASES.md) for the complete automated + manual QA test matrix.

------

## GitHub PR Workflow

1. Pull latest `main`:
   ```bash
   git checkout main
   git pull origin main
   ```
2. Create a feature branch scoped to your ownership area:
   ```bash
   git checkout -b feat/frontend-ui    # or docs/qa-tests
   ```
3. Commit only files within your assigned folders:
   ```bash
   git add tests/ docs/ README.md AI_DISCLOSURE.md
   git commit -m "test(qa): add pytest suite, test matrix, and hackathon docs"
   ```
4. Push and open a Pull Request targeting `main`:
   ```bash
   git push -u origin <branch-name>
   ```
5. Verify `python -m pytest -v` passes before merging and obtain review from a teammate.
