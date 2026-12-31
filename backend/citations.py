"""Exact character-span and phrase citation tracking for BriefReady.

Every extracted fact or vague term is anchored to verbatim character offsets
in the original client request so the system preserves exact client wording
and never fabricates quotes.
"""

from __future__ import annotations

import re
from typing import Dict, List, Optional, Pattern, Tuple

# Abbreviations where a trailing period does not typically end a sentence.
_ABBREVIATIONS = {
    "etc",
    "e.g",
    "i.e",
    "vs",
    "mr",
    "mrs",
    "ms",
    "dr",
    "st",
    "approx",
    "no",
    "rs",
    "inc",
    "ltd",
}


def split_sentences(text: str) -> List[Dict[str, object]]:
    """Split text into sentences/lines while preserving exact character offsets.

    Returns a list of dicts with keys: ``text``, ``start``, ``end``, ``line``.
    """
    if not text:
        return []

    spans: List[Dict[str, object]] = []
    n = len(text)
    seg_start = 0

    def _emit(raw_start: int, raw_end: int) -> None:
        # Trim outer whitespace while keeping accurate offsets into ``text``.
        s = raw_start
        e = raw_end
        while s < e and text[s].isspace():
            s += 1
        while e > s and text[e - 1].isspace():
            e -= 1
        if s < e:
            spans.append(
                {
                    "text": text[s:e],
                    "start": s,
                    "end": e,
                    "line": text.count("\n", 0, s) + 1,
                }
            )

    i = 0
    while i < n:
        ch = text[i]
        if ch == "\n":
            _emit(seg_start, i)
            seg_start = i + 1
        elif ch in ".!?":
            # Keep decimals (e.g. 2.5) and ellipsis together.
            if ch == "." and i > 0 and i + 1 < n and text[i - 1].isdigit() and text[i + 1].isdigit():
                i += 1
                continue
            if i + 1 < n and text[i + 1] in ".!?":
                i += 1
                continue

            next_idx = i + 1
            at_end = next_idx >= n
            followed_by_space = not at_end and text[next_idx].isspace()

            if at_end or followed_by_space:
                # Avoid splitting on common abbreviations when followed by lowercase.
                if ch == ".":
                    token_match = re.search(r"([A-Za-z.]+)$", text[seg_start:i])
                    token = token_match.group(1).lower() if token_match else ""
                    if token in _ABBREVIATIONS:
                        peek = next_idx
                        while peek < n and text[peek] in " \t":
                            peek += 1
                        if peek < n and text[peek].islower():
                            i += 1
                            continue

                _emit(seg_start, next_idx)
                seg_start = next_idx
        i += 1

    if seg_start < n:
        _emit(seg_start, n)

    return spans


def find_sentence_for_span(raw_text: str, start: int, end: int) -> str:
    """Return the exact containing sentence/line from ``raw_text``."""
    sentences = split_sentences(raw_text)
    for sent in sentences:
        s = int(sent["start"])
        e = int(sent["end"])
        if s <= start < e or (s < end <= e):
            return str(sent["text"])
    return raw_text[start:end]


def verify_citation(raw_text: str, citation: Dict[str, object]) -> bool:
    """Verify a citation's quote matches ``raw_text[start:end]`` verbatim."""
    start = citation.get("start")
    end = citation.get("end")
    quote = citation.get("quote")
    if not isinstance(start, int) or not isinstance(end, int) or not isinstance(quote, str):
        return False
    if start < 0 or end > len(raw_text) or start >= end:
        return False
    return raw_text[start:end] == quote


class CitationTracker:
    """Tracks verbatim character-span citations into the original client text."""

    def __init__(self, raw_text: str) -> None:
        self.raw_text = raw_text or ""
        self._sentences = split_sentences(self.raw_text)
        self._citations: List[Dict[str, object]] = []
        self._seen: Dict[Tuple[str, str, int, int], Dict[str, object]] = {}

    def _context_for(self, start: int, end: int) -> str:
        for sent in self._sentences:
            s = int(sent["start"])
            e = int(sent["end"])
            if s <= start < e or (s < end <= e):
                return str(sent["text"])
        return self.raw_text[start:end]

    def add_span(
        self,
        label: str,
        category: str,
        start: int,
        end: int,
        note: str = "",
    ) -> Dict[str, object]:
        """Record an exact character span citation and return it."""
        n = len(self.raw_text)
        safe_start = max(0, min(int(start), n))
        safe_end = max(safe_start, min(int(end), n))
        key = (category.lower(), label.lower(), safe_start, safe_end)
        if key in self._seen:
            return self._seen[key]

        quote = self.raw_text[safe_start:safe_end]
        citation: Dict[str, object] = {
            "id": f"C{len(self._citations) + 1}",
            "category": category,
            "label": label,
            "quote": quote,
            "start": safe_start,
            "end": safe_end,
            "line": self.raw_text.count("\n", 0, safe_start) + 1,
            "context": self._context_for(safe_start, safe_end),
            "note": note,
        }
        self._citations.append(citation)
        self._seen[key] = citation
        return citation

    def add_phrase(
        self,
        label: str,
        category: str,
        phrase: str,
        occurrence: int = 0,
        case_sensitive: bool = False,
        note: str = "",
    ) -> Optional[Dict[str, object]]:
        """Locate ``phrase`` in ``raw_text`` and record its exact span citation."""
        if not phrase:
            return None
        flags = 0 if case_sensitive else re.IGNORECASE
        matches = list(re.finditer(re.escape(phrase), self.raw_text, flags=flags))
        if occurrence < 0 or occurrence >= len(matches):
            return None
        match = matches[occurrence]
        return self.add_span(
            label=label,
            category=category,
            start=match.start(),
            end=match.end(),
            note=note,
        )

    def find_all_regex(
        self,
        pattern: str | Pattern[str],
        flags: int = re.IGNORECASE,
    ) -> List[Tuple[int, int, str]]:
        """Return all ``(start, end, exact_text)`` matches in ``raw_text``."""
        compiled = pattern if isinstance(pattern, re.Pattern) else re.compile(pattern, flags)
        return [(m.start(), m.end(), m.group(0)) for m in compiled.finditer(self.raw_text)]

    def to_list(self) -> List[Dict[str, object]]:
        """Return citations ordered by appearance in the original request."""
        return sorted(
            self._citations,
            key=lambda c: (int(c["start"]), int(c["end"]), str(c["id"])),
        )
