"""BriefReady rule-based analysis backend package."""

from backend.analyzer import analyze_request
from backend.brief_builder import build_brief, build_checklist, summarize_brief
from backend.citations import CitationTracker, verify_citation
from backend.extraction import extract_all, extract_confirmed, extract_vague_terms
from backend.question_generator import format_questions_message, generate_questions

__all__ = [
    "CitationTracker",
    "verify_citation",
    "extract_all",
    "extract_confirmed",
    "extract_vague_terms",
    "analyze_request",
    "generate_questions",
    "format_questions_message",
    "build_brief",
    "build_checklist",
    "summarize_brief",
]
