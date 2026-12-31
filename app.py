"""BriefReady — From Chaos to Clarity.

Flask backend server (session-first, pure Python rule-based engine,
no external AI APIs, no permanent database storage by default).
"""

from __future__ import annotations

import os
import secrets
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from flask import Flask, Response, jsonify, request, send_from_directory, session
from werkzeug.security import check_password_hash

from backend.analyzer import analyze_request
from backend.brief_builder import build_brief, summarize_brief
from backend.question_generator import format_questions_message, generate_questions

BASE_DIR = Path(__file__).resolve().parent
FRONTEND_DIR = BASE_DIR / "frontend"
FRONTEND_TEMPLATES_DIR = FRONTEND_DIR / "templates"
FRONTEND_STATIC_DIR = FRONTEND_DIR / "static"

MAX_RAW_REQUEST_LENGTH = 50_000
MAX_BRIEFS_PER_SESSION = 10

# Thread-safe in-memory session store for full brief payloads (avoids Flask's
# ~4 KB signed cookie limit while keeping storage strictly session-scoped with
# zero database or disk persistence).
_SESSION_BRIEF_STORE: Dict[str, Dict[str, Dict[str, Any]]] = {}
_STORE_LOCK = threading.Lock()


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def _get_or_create_sid() -> str:
    sid = session.get("sid")
    if not isinstance(sid, str) or not sid:
        sid = uuid.uuid4().hex
        session["sid"] = sid
    return sid


def _parse_json_body() -> Tuple[Optional[Dict[str, Any]], Optional[Tuple[Response, int]]]:
    """Strictly parse a JSON object request body and return 400 on malformed input."""
    if not request.data and not request.is_json:
        return None, (
            jsonify(
                {
                    "error": "Bad Request",
                    "message": "Request body must be a valid non-empty JSON object.",
                }
            ),
            400,
        )

    data = request.get_json(silent=True)
    if data is None:
        return None, (
            jsonify(
                {
                    "error": "Bad Request",
                    "message": "Malformed JSON payload. Check syntax and Content-Type: application/json.",
                }
            ),
            400,
        )
    if not isinstance(data, dict):
        return None, (
            jsonify(
                {
                    "error": "Bad Request",
                    "message": "JSON payload must be an object (key-value pairs).",
                }
            ),
            400,
        )
    return data, None


def _store_brief_in_session(brief: Dict[str, Any]) -> Dict[str, Any]:
    """Save full brief in process memory keyed by session ID and summary in Flask session."""
    sid = _get_or_create_sid()
    brief_id = str(brief["brief_id"])
    summary = summarize_brief(brief)

    with _STORE_LOCK:
        bucket = _SESSION_BRIEF_STORE.setdefault(sid, {})
        bucket[brief_id] = brief
        # Trim oldest entries beyond cap.
        while len(bucket) > MAX_BRIEFS_PER_SESSION:
            oldest_key = next(iter(bucket))
            del bucket[oldest_key]

    saved_summaries: List[Dict[str, Any]] = list(session.get("saved_briefs", []))
    saved_summaries = [item for item in saved_summaries if item.get("brief_id") != brief_id]
    saved_summaries.append(summary)
    session["saved_briefs"] = saved_summaries[-MAX_BRIEFS_PER_SESSION:]
    session.modified = True
    return summary


def _clear_session_briefs(sid: Optional[str]) -> None:
    if not sid:
        return
    with _STORE_LOCK:
        _SESSION_BRIEF_STORE.pop(sid, None)


def _try_serve_frontend_file(filename: str) -> Optional[Response]:
    """Safely serve a file from ``frontend/`` if it exists (no path traversal)."""
    for directory in (FRONTEND_STATIC_DIR, FRONTEND_TEMPLATES_DIR, FRONTEND_DIR):
        if not directory.is_dir():
            continue
        candidate = (directory / filename).resolve()
        try:
            candidate.relative_to(directory.resolve())
        except ValueError:
            continue
        if candidate.is_file():
            return send_from_directory(directory, filename)
    return None


def create_app() -> Flask:
    """Application factory for BriefReady."""
    app = Flask(__name__, static_folder=None, template_folder=None)

    app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY") or secrets.token_hex(32)
    app.config["SESSION_COOKIE_HTTPONLY"] = True
    app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
    app.config["SESSION_COOKIE_SECURE"] = os.environ.get("FLASK_ENV") == "production"
    app.config["MAX_CONTENT_LENGTH"] = 1 * 1024 * 1024  # 1 MB safety cap

    # Optional pre-hashed demo password (never plaintext). If unset, demo login
    # verifies input shape only and never stores the submitted password.
    configured_password_hash = os.environ.get("BRIEFREADY_DEMO_PASSWORD_HASH", "").strip()

    # ------------------------------------------------------------------
    # Health & Auth (Explicit Demo Session Mode)
    # ------------------------------------------------------------------

    @app.get("/api/health")
    def health() -> Tuple[Response, int]:
        return jsonify({"status": "ok", "app": "BriefReady"}), 200

    @app.post("/api/login")
    def login() -> Tuple[Response, int]:
        payload, err = _parse_json_body()
        if err:
            return err

        username = payload.get("username")
        password = payload.get("password")
        if not isinstance(username, str) or not username.strip():
            return (
                jsonify(
                    {
                        "error": "Bad Request",
                        "message": "Field 'username' must be a non-empty string.",
                    }
                ),
                400,
            )
        if not isinstance(password, str) or len(password) < 4:
            return (
                jsonify(
                    {
                        "error": "Bad Request",
                        "message": "Field 'password' must be a string with at least 4 characters.",
                    }
                ),
                400,
            )

        if configured_password_hash and not check_password_hash(configured_password_hash, password):
            return (
                jsonify(
                    {
                        "error": "Unauthorized",
                        "message": "Invalid demo credentials.",
                    }
                ),
                401,
            )

        # Regenerate session state on login; never store plaintext password or hash.
        old_sid = session.get("sid")
        _clear_session_briefs(old_sid if isinstance(old_sid, str) else None)
        session.clear()

        clean_username = username.strip()[:80]
        session["sid"] = uuid.uuid4().hex
        session["user"] = {
            "user_id": f"demo-{uuid.uuid4().hex[:8]}",
            "username": clean_username,
            "role": "demo_user",
            "logged_in_at": _utc_now_iso(),
        }
        session["demo_mode"] = True
        session["saved_briefs"] = []
        session.modified = True

        return (
            jsonify(
                {
                    "authenticated": True,
                    "demo_mode": True,
                    "auth_mode": "demo_session",
                    "user": session["user"],
                    "notice": (
                        "Signed in using demo session mode. Passwords are never stored "
                        "in plaintext and no permanent database is used."
                    ),
                }
            ),
            200,
        )

    @app.post("/api/logout")
    def logout() -> Tuple[Response, int]:
        sid = session.get("sid")
        _clear_session_briefs(sid if isinstance(sid, str) else None)
        session.clear()
        return (
            jsonify(
                {
                    "authenticated": False,
                    "demo_mode": True,
                    "message": "Logged out and session data cleared.",
                }
            ),
            200,
        )

    @app.get("/api/session")
    def get_session_status() -> Tuple[Response, int]:
        user = session.get("user")
        saved_briefs = session.get("saved_briefs", [])
        return (
            jsonify(
                {
                    "authenticated": bool(user),
                    "demo_mode": True,
                    "auth_mode": "demo_session",
                    "user": user if user else None,
                    "saved_briefs_count": len(saved_briefs),
                    "saved_briefs": saved_briefs,
                    "storage": "flask_session_memory_only",
                    "notice": (
                        "Demo mode session authentication — no plaintext passwords are "
                        "stored and no permanent database is used."
                    ),
                }
            ),
            200,
        )

    # ------------------------------------------------------------------
    # Core BriefReady Endpoints
    # ------------------------------------------------------------------

    @app.post("/api/analyze")
    def analyze() -> Tuple[Response, int]:
        payload, err = _parse_json_body()
        if err:
            return err

        raw_request = payload.get("raw_request")
        if not isinstance(raw_request, str) or not raw_request.strip():
            return (
                jsonify(
                    {
                        "error": "Bad Request",
                        "message": "Field 'raw_request' is required and must be a non-empty string.",
                    }
                ),
                400,
            )
        if len(raw_request) > MAX_RAW_REQUEST_LENGTH:
            return (
                jsonify(
                    {
                        "error": "Bad Request",
                        "message": f"Field 'raw_request' exceeds maximum length of {MAX_RAW_REQUEST_LENGTH} characters.",
                    }
                ),
                400,
            )

        result = analyze_request(raw_request)
        return jsonify(result), 200

    @app.post("/api/generate-questions")
    def api_generate_questions() -> Tuple[Response, int]:
        payload, err = _parse_json_body()
        if err:
            return err

        raw_request = payload.get("raw_request")
        analysis_obj = payload.get("analysis")
        has_lists = "unclear" in payload or "missing" in payload

        if isinstance(raw_request, str) and raw_request.strip():
            if len(raw_request) > MAX_RAW_REQUEST_LENGTH:
                return (
                    jsonify(
                        {
                            "error": "Bad Request",
                            "message": f"Field 'raw_request' exceeds maximum length of {MAX_RAW_REQUEST_LENGTH} characters.",
                        }
                    ),
                    400,
                )
            analysis = analyze_request(raw_request)
            questions = generate_questions(analysis=analysis)
        elif isinstance(analysis_obj, dict):
            questions = generate_questions(analysis=analysis_obj)
        elif has_lists:
            unclear = payload.get("unclear", [])
            missing = payload.get("missing", [])
            if not isinstance(unclear, list) or not isinstance(missing, list):
                return (
                    jsonify(
                        {
                            "error": "Bad Request",
                            "message": "Fields 'unclear' and 'missing' must be JSON arrays.",
                        }
                    ),
                    400,
                )
            questions = generate_questions(unclear=unclear, missing=missing)
        else:
            return (
                jsonify(
                    {
                        "error": "Bad Request",
                        "message": (
                            "Provide either a non-empty 'raw_request' string, an 'analysis' object, "
                            "or 'unclear'/'missing' arrays."
                        ),
                    }
                ),
                400,
            )

        priority_summary = {
            "high": sum(1 for q in questions if q.get("priority") == "high"),
            "medium": sum(1 for q in questions if q.get("priority") == "medium"),
            "low": sum(1 for q in questions if q.get("priority") == "low"),
        }

        return (
            jsonify(
                {
                    "questions": questions,
                    "count": len(questions),
                    "priority_summary": priority_summary,
                    "follow_up_message": format_questions_message(questions),
                }
            ),
            200,
        )

    @app.post("/api/save-brief")
    def save_brief() -> Tuple[Response, int]:
        payload, err = _parse_json_body()
        if err:
            return err

        raw_request = payload.get("raw_request")
        if raw_request is not None and (not isinstance(raw_request, str) or not raw_request.strip()):
            return (
                jsonify(
                    {
                        "error": "Bad Request",
                        "message": "If provided, 'raw_request' must be a non-empty string.",
                    }
                ),
                400,
            )

        # Build from fresh analysis when raw_request is supplied; otherwise accept edited sections.
        if isinstance(raw_request, str):
            base_analysis = analyze_request(raw_request)
        elif isinstance(payload.get("analysis"), dict):
            base_analysis = dict(payload["analysis"])
            raw_request = str(base_analysis.get("raw_request", "")).strip()
        elif isinstance(payload.get("sections"), dict) or any(
            key in payload for key in ("confirmed", "unclear", "missing", "checklist", "questions", "title")
        ):
            sections = payload.get("sections") if isinstance(payload.get("sections"), dict) else {}
            base_analysis = {
                "confirmed": payload.get("confirmed", sections.get("confirmed", [])),
                "excluded": payload.get("excluded", sections.get("excluded", [])),
                "unclear": payload.get("unclear", sections.get("unclear", [])),
                "missing": payload.get("missing", sections.get("missing", [])),
                "citations": payload.get("citations", []),
                "questions": payload.get("questions", []),
                "checklist": payload.get("checklist"),
            }
            raw_request = ""
        else:
            return (
                jsonify(
                    {
                        "error": "Bad Request",
                        "message": "Provide a valid 'raw_request', 'analysis', or edited brief fields to save.",
                    }
                ),
                400,
            )

        sections = payload.get("sections") if isinstance(payload.get("sections"), dict) else {}
        overrides: Dict[str, Any] = {}
        for key in ("brief_id", "title", "deliverables", "checklist", "questions", "notes", "created_at"):
            if key in payload:
                overrides[key] = payload[key]
        for section_key in ("confirmed", "excluded", "unclear", "missing"):
            if section_key in payload:
                overrides[section_key] = payload[section_key]
            elif section_key in sections:
                overrides[section_key] = sections[section_key]

        brief = build_brief(raw_request=raw_request, analysis=base_analysis, overrides=overrides)
        summary = _store_brief_in_session(brief)

        return (
            jsonify(
                {
                    "brief_id": brief["brief_id"],
                    "summary": summary,
                    "saved_in": "flask_session",
                    "demo_mode": True,
                    "brief": brief,
                    "message": "Brief saved in the current session (no permanent database storage).",
                }
            ),
            200,
        )

    # ------------------------------------------------------------------
    # Frontend Static / Template Serving with Graceful JSON Fallback
    # ------------------------------------------------------------------

    @app.get("/")
    def index() -> Tuple[Response, int]:
        for name in ("index.html",):
            response = _try_serve_frontend_file(name)
            if response is not None:
                return response, 200
        return (
            jsonify(
                {
                    "app": "BriefReady",
                    "tagline": "From Chaos to Clarity",
                    "status": "ok",
                    "demo_mode": True,
                    "message": "Frontend files are not merged yet. Backend API endpoints are active.",
                    "endpoints": [
                        "GET /api/health",
                        "POST /api/login",
                        "POST /api/logout",
                        "GET /api/session",
                        "POST /api/analyze",
                        "POST /api/generate-questions",
                        "POST /api/save-brief",
                    ],
                }
            ),
            200,
        )

    @app.get("/<path:filename>")
    def serve_frontend_asset(filename: str) -> Tuple[Response, int]:
        if filename.startswith("api/"):
            allowed_methods = sorted(
                {
                    method
                    for rule in app.url_map.iter_rules()
                    if rule.rule == f"/{filename}" and rule.endpoint != "serve_frontend_asset"
                    for method in (rule.methods or set())
                    if method not in {"HEAD", "OPTIONS"}
                }
            )
            if allowed_methods:
                resp = jsonify(
                    {
                        "error": "Method Not Allowed",
                        "message": (
                            f"Method '{request.method}' is not allowed for '/{filename}'. "
                            f"Allowed: {', '.join(allowed_methods)}."
                        ),
                    }
                )
                resp.headers["Allow"] = ", ".join(allowed_methods)
                return resp, 405
            return (
                jsonify(
                    {
                        "error": "Not Found",
                        "message": f"API endpoint '/{filename}' does not exist.",
                    }
                ),
                404,
            )
        response = _try_serve_frontend_file(filename)
        if response is not None:
            return response, 200
        return (
            jsonify(
                {
                    "error": "Not Found",
                    "message": f"Requested resource '/{filename}' was not found.",
                    "frontend_merged": FRONTEND_DIR.is_dir(),
                }
            ),
            404,
        )

    # ------------------------------------------------------------------
    # Clean JSON Error Handlers
    # ------------------------------------------------------------------

    @app.errorhandler(400)
    def handle_400(error: Any) -> Tuple[Response, int]:
        return (
            jsonify(
                {
                    "error": "Bad Request",
                    "message": getattr(error, "description", "Invalid request."),
                }
            ),
            400,
        )

    @app.errorhandler(404)
    def handle_404(_error: Any) -> Tuple[Response, int]:
        return (
            jsonify(
                {
                    "error": "Not Found",
                    "message": "The requested resource or endpoint does not exist.",
                }
            ),
            404,
        )

    @app.errorhandler(405)
    def handle_405(error: Any) -> Tuple[Response, int]:
        return (
            jsonify(
                {
                    "error": "Method Not Allowed",
                    "message": getattr(error, "description", "HTTP method is not allowed for this endpoint."),
                }
            ),
            405,
        )

    @app.errorhandler(500)
    def handle_500(_error: Any) -> Tuple[Response, int]:
        return (
            jsonify(
                {
                    "error": "Internal Server Error",
                    "message": "An unexpected error occurred while processing the request.",
                }
            ),
            500,
        )

    return app


app = create_app()


if __name__ == "__main__":
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "5000"))
    debug = os.environ.get("FLASK_DEBUG", "false").lower() in {"1", "true", "yes"}
    app.run(host=host, port=port, debug=debug)
