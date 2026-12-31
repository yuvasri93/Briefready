"""Prioritised, polite client clarification question generator for BriefReady."""

from __future__ import annotations

from typing import Dict, List, Optional, Sequence, Set, Tuple

_PRIORITY_RANK: Dict[str, int] = {"high": 1, "medium": 2, "low": 3}

_MISSING_TEMPLATES: Dict[str, Tuple[str, str, str, str]] = {
    "Number of pages": (
        "high",
        "Scope",
        "Could you please share the exact number of pages (and their titles, e.g., Home, About, Contact) you would like included?",
        "Prevents scope creep and lets the team estimate effort accurately.",
    ),
    "Number of screens": (
        "high",
        "Scope",
        "Could you please confirm the exact number of screens and list the key user flows required?",
        "Defines core app scope and engineering effort upfront.",
    ),
    "Content owner": (
        "high",
        "Ownership",
        "Could you please confirm who will be responsible for providing and approving all final text, images, and brand assets?",
        "Avoids project delays caused by missing copy or media assets.",
    ),
    "Exact deadline": (
        "high",
        "Timeline",
        "Could you please confirm your exact target launch date (including timezone) and any key review milestones?",
        "Allows realistic scheduling and ensures launch expectations align.",
    ),
    "Acceptance criteria": (
        "high",
        "Quality",
        "Could you please share what specific criteria must be met for you to consider this project complete and ready for sign-off?",
        "Creates a shared, objective definition of done before delivery.",
    ),
    "Budget": (
        "medium",
        "Budget",
        "Could you please share an estimated budget range (with currency) so we can recommend the best scope and options?",
        "Ensures proposed features and design effort fit your financial plan.",
    ),
    "Target audience": (
        "medium",
        "Audience",
        "Could you please describe your primary target audience and the main action you want them to take?",
        "Guides layout, messaging, and usability decisions.",
    ),
    "Design references": (
        "low",
        "Design",
        "Could you please share 2–3 examples of sites or styles you like (along with any brand colors, logo, or fonts)?",
        "Reduces subjective design revisions during review.",
    ),
}

_UNCLEAR_TERM_TEMPLATES: Dict[str, Tuple[str, str]] = {
    "modern": (
        "You mentioned \"{quote}\" — could you please share 1–2 examples or describe the visual style, colors, and typography you picture?",
        "Translates a subjective aesthetic term into concrete visual direction.",
    ),
    "clean": (
        "You mentioned \"{quote}\" — could you clarify what that means for your layout (e.g., generous whitespace, minimal sections, limited colors)?",
        "Aligns visual density and layout expectations before design begins.",
    ),
    "nice": (
        "You mentioned \"{quote}\" — could you share an example of a look or experience that feels right to you?",
        "Replaces vague preference with an actionable visual benchmark.",
    ),
    "simple": (
        "You mentioned \"{quote}\" — could you confirm which essential features and steps must be included, and what should intentionally be left out?",
        "Clarifies minimalism vs. missing functionality.",
    ),
    "user-friendly": (
        "You mentioned \"{quote}\" — which key user tasks should be effortless, and are there specific devices or accessibility needs to support?",
        "Turns a broad UX phrase into testable user flows.",
    ),
    "easy to use": (
        "You mentioned \"{quote}\" — which core tasks should a first-time visitor complete without help?",
        "Defines concrete usability goals for design and QA.",
    ),
    "quickly": (
        "You mentioned \"{quote}\" — could you please share a specific target date or turnaround window you are aiming for?",
        "Replaces subjective urgency with a verifiable schedule.",
    ),
    "quick": (
        "You mentioned \"{quote}\" — what exact turnaround date or timeframe would work best for you?",
        "Establishes a clear delivery commitment.",
    ),
    "asap": (
        "You mentioned \"{quote}\" — could you confirm the exact calendar date this is needed by and whether any phased launch is acceptable?",
        "Aligns urgency with real capacity and trade-offs.",
    ),
    "as soon as possible": (
        "You mentioned \"{quote}\" — could you confirm the earliest firm date you need this delivered and any hard external deadline?",
        "Turns open urgency into a concrete milestone.",
    ),
    "soon": (
        "You mentioned \"{quote}\" — could you clarify which specific date or week you mean by that?",
        "Prevents schedule misalignment.",
    ),
    "later": (
        "You mentioned \"{quote}\" — should this be deferred to a future phase, and if so, when would you like to revisit it?",
        "Separates Phase 1 deliverables from follow-up work.",
    ),
    "affordable": (
        "You mentioned \"{quote}\" — could you share a numeric budget range or cap (with currency) that works for you?",
        "Ensures scope proposals match realistic cost expectations.",
    ),
    "cheap": (
        "You mentioned \"{quote}\" — could you confirm your target budget range and which features matter most if we need to prioritize?",
        "Balances cost constraints with essential deliverables.",
    ),
    "few pages": (
        "You mentioned \"{quote}\" — could you please confirm the exact number of pages and list each page name?",
        "Locks in page count and content scope.",
    ),
    "some pages": (
        "You mentioned \"{quote}\" — could you please list the exact pages you expect included?",
        "Removes ambiguity around sitemap size.",
    ),
    "several pages": (
        "You mentioned \"{quote}\" — could you confirm the exact page count and page list?",
        "Prevents unplanned additions during development.",
    ),
    "etc": (
        "You mentioned \"{quote}\" — could you please list all remaining items or features explicitly so nothing important is missed?",
        "Closes open-ended scope before work starts.",
    ),
    "and more": (
        "You mentioned \"{quote}\" — could you specify every additional deliverable or feature you have in mind?",
        "Eliminates unstated assumptions in project scope.",
    ),
    "and so on": (
        "You mentioned \"{quote}\" — could you list the remaining items explicitly so we can capture them in the brief?",
        "Ensures the brief reflects the complete agreed scope.",
    ),
}

_CATEGORY_PRIORITY: Dict[str, str] = {
    "Timeline": "high",
    "Scope": "high",
    "Budget": "high",
    "Ownership": "high",
    "Usability": "medium",
    "Design": "medium",
    "Quality": "medium",
    "Audience": "medium",
    "General": "low",
}

_CATEGORY_FALLBACK_QUESTION: Dict[str, Tuple[str, str]] = {
    "Timeline": (
        "You mentioned \"{quote}\" — could you please confirm a specific date or milestone window?",
        "Turns relative timing into a concrete schedule.",
    ),
    "Scope": (
        "You mentioned \"{quote}\" — could you please clarify the exact count, list, or boundary you expect here?",
        "Prevents ambiguous or unbounded scope.",
    ),
    "Budget": (
        "You mentioned \"{quote}\" — could you share a specific budget range (with currency)?",
        "Aligns scope recommendations with your budget.",
    ),
    "Usability": (
        "You mentioned \"{quote}\" — could you describe the specific user flow or device expectations behind this?",
        "Makes experience expectations concrete and testable.",
    ),
    "Design": (
        "You mentioned \"{quote}\" — could you share 1–2 visual references or brand preferences to clarify what you have in mind?",
        "Reduces guesswork during visual design.",
    ),
    "Quality": (
        "You mentioned \"{quote}\" — is there a measurable standard or acceptance target you would like us to hit?",
        "Turns a subjective descriptor into an objective check.",
    ),
}


def generate_questions(
    analysis: Optional[Dict[str, object]] = None,
    unclear: Optional[Sequence[Dict[str, object]]] = None,
    missing: Optional[Sequence[Dict[str, object]]] = None,
) -> List[Dict[str, object]]:
    """Generate prioritised, polite clarification questions from unclear and missing items.

    Call either with ``generate_questions(analysis_dict)`` or
    ``generate_questions(unclear=..., missing=...)``.
    """
    if analysis is not None:
        if unclear is None:
            raw_unclear = analysis.get("unclear", [])
            unclear = raw_unclear if isinstance(raw_unclear, list) else []
        if missing is None:
            raw_missing = analysis.get("missing", [])
            missing = raw_missing if isinstance(raw_missing, list) else []

    unclear_list = list(unclear or [])
    missing_list = list(missing or [])

    questions: List[Dict[str, object]] = []
    seen_targets: Set[str] = set()

    # 1. Questions from missing required information
    for item in missing_list:
        if not isinstance(item, dict):
            continue
        field = str(item.get("field", "")).strip()
        if not field:
            continue
        key = f"missing:{field.lower()}"
        if key in seen_targets:
            continue
        seen_targets.add(key)

        default_priority, default_category, default_q, default_why = _MISSING_TEMPLATES.get(
            field,
            (
                str(item.get("priority", "medium")).lower(),
                str(item.get("category", "General")),
                f"Could you please clarify and confirm the exact details for {field}?",
                "Resolves an unspecified requirement before kickoff.",
            ),
        )
        priority = str(item.get("priority") or default_priority).lower()
        if priority not in _PRIORITY_RANK:
            priority = "medium"

        related_quotes = item.get("related_quotes") or []
        quote_str = ", ".join(str(q) for q in related_quotes) if isinstance(related_quotes, list) else ""

        question_text = default_q
        if quote_str and field == "Exact deadline":
            question_text = (
                f"You mentioned \"{quote_str}\" — could you please confirm your exact target launch date "
                "(including timezone) and any key review milestones?"
            )
        elif quote_str and field in {"Number of pages", "Number of screens"}:
            unit = "pages" if "pages" in field.lower() else "screens"
            question_text = (
                f"You mentioned \"{quote_str}\" — could you please share the exact number of {unit} "
                f"and list each one you need included?"
            )
        elif quote_str and field == "Budget":
            question_text = (
                f"You mentioned \"{quote_str}\" — could you please share a concrete budget range "
                "(with currency) so we can plan the right scope?"
            )

        questions.append(
            {
                "priority": priority,
                "priority_rank": _PRIORITY_RANK[priority],
                "category": str(item.get("category") or default_category),
                "source_type": "missing",
                "target": field,
                "quote": quote_str,
                "question": question_text,
                "why_it_matters": default_why,
            }
        )

    # 2. Questions from unclear/vague client wording
    for item in unclear_list:
        if not isinstance(item, dict):
            continue
        term = str(item.get("term") or item.get("value") or item.get("quote") or "").strip()
        quote = str(item.get("quote") or item.get("value") or term).strip()
        if not term:
            continue
        term_lower = term.lower()
        key = f"unclear:{term_lower}"
        if key in seen_targets:
            continue
        seen_targets.add(key)

        category = str(item.get("category") or "General")
        priority = _CATEGORY_PRIORITY.get(category, "medium")
        negated = bool(item.get("negated", False))

        # Avoid duplicating an already-phrased exact deadline / page count / budget question
        # while still preserving the unclear term's question when helpful.
        if term_lower in {"quickly", "quick", "asap", "as soon as possible", "soon"} and "missing:exact deadline" in seen_targets:
            continue
        if term_lower in {"few pages", "some pages", "several pages", "couple of pages"} and "missing:number of pages" in seen_targets:
            continue
        if term_lower in {"few screens", "some screens"} and "missing:number of screens" in seen_targets:
            continue
        if term_lower in {"affordable", "cheap", "budget-friendly", "low-cost", "inexpensive"} and "missing:budget" in seen_targets:
            continue

        if negated:
            question_text = (
                f"You noted a preference away from \"{quote}\" — could you please describe or share "
                "an example of what you would prefer instead?"
            )
            why_it_matters = "Confirms what to avoid and what direction to take instead."
        elif term_lower in _UNCLEAR_TERM_TEMPLATES:
            tmpl, why_it_matters = _UNCLEAR_TERM_TEMPLATES[term_lower]
            question_text = tmpl.format(quote=quote)
        else:
            tmpl, why_it_matters = _CATEGORY_FALLBACK_QUESTION.get(
                category,
                (
                    "You mentioned \"{quote}\" — could you please clarify what you specifically expect here?",
                    "Replaces vague wording with clear, agreed requirements.",
                ),
            )
            question_text = tmpl.format(quote=quote)

        questions.append(
            {
                "priority": priority,
                "priority_rank": _PRIORITY_RANK[priority],
                "category": category,
                "source_type": "unclear",
                "target": term,
                "quote": quote,
                "question": question_text,
                "why_it_matters": why_it_matters,
            }
        )

    # Sort deterministically: priority rank, missing before unclear, then category/target.
    questions.sort(
        key=lambda q: (
            int(q["priority_rank"]),
            0 if q["source_type"] == "missing" else 1,
            str(q["category"]),
            str(q["target"]).lower(),
        )
    )

    for idx, q in enumerate(questions, start=1):
        q["id"] = f"Q{idx}"

    return questions


def format_questions_message(
    questions: Sequence[Dict[str, object]],
    greeting: str = "Hi,",
    closing: str = "Thank you! Once these are confirmed, we can finalize the project brief and get started.",
) -> str:
    """Format prioritised clarification questions into a polite copy-ready client message."""
    if not questions:
        return (
            f"{greeting}\n\n"
            "Thank you for sharing your request! All key details look clear and ready to proceed."
        )

    lines = [
        greeting,
        "",
        "Thank you for sharing your project request! To make sure we align on every detail and avoid surprises, could you please help clarify the following items?",
        "",
    ]

    for idx, q in enumerate(questions, start=1):
        prio = str(q.get("priority", "medium")).capitalize()
        lines.append(f"{idx}. [{prio}] {q.get('question', '')}")

    lines.extend(["", closing])
    return "\n".join(lines)
