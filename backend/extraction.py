"""Context-aware rule-based extraction engine for BriefReady.

Extracts:
- Confirmed explicit information (deliverables, page/screen counts, dates,
  timelines, budgets, content owners, acceptance criteria, target audience,
  concrete features, platforms/technologies, and explicit exclusions).
- Vague/ambiguous terms requiring client clarification, with category,
  rationale, negation awareness, and exact character spans.

Pure Python, deterministic, zero external AI APIs, never invents details.
"""

from __future__ import annotations

import re
from typing import Dict, List, Optional, Sequence, Tuple

from backend.citations import find_sentence_for_span

# Written numbers supported for explicit counts (1-20 plus single).
_WORD_NUMBERS: Dict[str, int] = {
    "single": 1,
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
    "nine": 9,
    "ten": 10,
    "eleven": 11,
    "twelve": 12,
    "thirteen": 13,
    "fourteen": 14,
    "fifteen": 15,
    "sixteen": 16,
    "seventeen": 17,
    "eighteen": 18,
    "nineteen": 19,
    "twenty": 20,
}

_NUMBER_WORD_PATTERN = "|".join(sorted(_WORD_NUMBERS.keys(), key=len, reverse=True))

# Deliverable rules ordered from most specific to most general to avoid overlap.
_DELIVERABLE_RULES: List[Tuple[str, str]] = [
    ("E-Commerce Website", r"\be[\s-]?commerce\s+(?:web\s*site|site|store|shop|platform)\b"),
    ("E-Commerce Store", r"\b(?:online\s+store|online\s+shop|e[\s-]?commerce)\b"),
    ("Web Application", r"\bweb\s+(?:app|application|portal)\b"),
    ("Mobile App", r"\b(?:mobile|ios|android)\s+(?:app|application)\b"),
    ("Landing Page", r"\blanding\s+pages?\b"),
    ("Website", r"\b(?:web\s*sites?|home\s*pages?|web\s*pages?|(?<!on-)(?<!off-)(?<!on)(?<!off)sites?)\b"),
    ("Dashboard", r"\b(?:admin\s+)?dashboards?\b|\badmin\s+panel\b"),
    ("API / Backend", r"\b(?:rest\s+)?apis?\b|\bback[\s-]?end(?:\s+service)?\b"),
    ("Chatbot", r"\bchat\s*bots?\b"),
    ("Portfolio", r"\bportfolio(?:\s+site)?\b"),
    ("Blog", r"\bblogs?\b"),
    ("Logo / Branding", r"\b(?:brand\s+identity|branding|logos?)\b"),
    ("Email Campaign", r"\b(?:email\s+campaigns?|newsletters?)\b"),
    ("Presentation / Deck", r"\b(?:pitch\s+decks?|presentations?|slide\s+decks?)\b"),
    ("Brochure", r"\bbrochures?\b"),
    ("Poster / Flyer", r"\b(?:posters?|flyers?)\b"),
    ("Report", r"\breports?\b"),
    ("Video", r"\b(?:promo\s+)?videos?\b"),
    ("Mobile / Software App", r"\bapps?\b"),
]

# Concrete named features.
_FEATURE_RULES: List[Tuple[str, str]] = [
    ("Contact form", r"\bcontact\s+form\b"),
    ("User authentication", r"\b(?:user\s+)?(?:login|log\s*in|sign[\s-]?up|registration|authentication)\b"),
    ("Payment integration", r"\b(?:payment\s+(?:gateway|integration|processing)|checkout|stripe|razorpay|paypal)\b"),
    ("Booking system", r"\b(?:booking|appointment|reservation)\s+(?:system|form|flow|calendar)\b"),
    ("Shopping cart", r"\bshopping\s+cart\b"),
    ("Search bar", r"\bsearch\s+(?:bar|functionality|feature|box)\b"),
    ("FAQ section", r"\bfaqs?(?:\s+section)?\b"),
    ("Image gallery", r"\b(?:photo|image)\s+gallery\b|\bgallery\b"),
    ("Newsletter signup", r"\bnewsletter\s+(?:sign[\s-]?up|form|subscription)\b"),
    ("Dark mode", r"\bdark\s+mode\b"),
    ("Multilingual support", r"\bmulti[\s-]?lingual(?:\s+support)?\b"),
    ("Analytics tracking", r"\b(?:google\s+)?analytics\b"),
    ("Live chat", r"\blive\s+chat\b"),
    ("Testimonials section", r"\btestimonials?(?:\s+section)?\b"),
    ("Pricing table", r"\bpricing\s+(?:page|table|section)\b"),
    ("Blog section", r"\bblog\s+section\b"),
    ("Map embed", r"\bgoogle\s+maps?\b|\binteractive\s+map\b"),
    ("Social media links", r"\bsocial\s+media\s+(?:links|integration|icons)\b"),
]

# Explicit platforms / technologies.
_TECH_RULES: List[Tuple[str, str]] = [
    ("WordPress", r"\bwordpress\b"),
    ("Shopify", r"\bshopify\b"),
    ("Webflow", r"\bwebflow\b"),
    ("Squarespace", r"\bsquarespace\b"),
    ("Wix", r"\bwix\b"),
    ("Flask", r"\bflask\b"),
    ("Django", r"\bdjango\b"),
    ("Python", r"\bpython\b"),
    ("React", r"\breact(?:\.js)?\b"),
    ("Next.js", r"\bnext\.js\b"),
    ("Figma", r"\bfigma\b"),
    ("HTML/CSS", r"\bhtml\s*/\s*css\b"),
    ("iOS", r"\bios\b"),
    ("Android", r"\bandroid\b"),
]

# Vague term rules: (pattern, canonical_term, category, reason)
# Ordered from longer/specific phrases to single words so spans do not overlap.
_VAGUE_RULES: List[Tuple[str, str, str, str]] = [
    # Timeline / Urgency phrases
    (r"\bas\s+soon\s+as\s+possible\b", "as soon as possible", "Timeline", "Does not state an exact delivery date or timezone."),
    (r"\ba\.?s\.?a\.?p\.?(?=\s|$|[,;:!?\)])", "ASAP", "Timeline", "Urgency is subjective; needs a concrete target date."),
    (r"\bright\s+away\b", "right away", "Timeline", "Does not define a specific deadline or milestone date."),
    (r"\bin\s+a\s+few\s+(?:days|weeks|months)\b", "in a few days/weeks/months", "Timeline", "Time range is unquantified; needs a specific date."),
    (r"\bnext\s+few\s+(?:days|weeks|months)\b", "next few days/weeks/months", "Timeline", "Time window is vague; needs a concrete deadline."),
    (r"\bcouple\s+of\s+(?:days|weeks|months)\b", "couple of days/weeks/months", "Timeline", "Approximate duration without a confirmed target date."),
    (r"\bfew\s+(?:days|weeks|months)\b", "few days/weeks/months", "Timeline", "Duration is unquantified; needs a confirmed deadline."),
    (r"\bno\s+rush\b", "no rush", "Timeline", "No delivery expectation or target window is defined."),
    (r"\bquickly\b", "quickly", "Timeline", "Delivery speed is subjective; needs an exact deadline."),
    (r"\bquick\b", "quick", "Timeline", "Subjective turnaround time; needs a specific date."),
    (r"\burgently\b", "urgently", "Timeline", "Urgency level is undefined without a firm deadline."),
    (r"\burgent\b", "urgent", "Timeline", "Urgency level is undefined without a firm deadline."),
    (r"\bsoon\b", "soon", "Timeline", "Relative timing word with no concrete target date."),
    (r"\bshortly\b", "shortly", "Timeline", "Relative timing word with no concrete target date."),
    (r"\bimmediately\b", "immediately", "Timeline", "Needs a concrete launch date, time, and handoff readiness."),
    (r"\blater\b", "later", "Timeline", "Deferred timing with no scheduled phase or date."),
    (r"\beventually\b", "eventually", "Timeline", "Open-ended timing with no milestone or target date."),
    (r"\bwhenever\b", "whenever", "Timeline", "No agreed schedule or delivery target."),
    (r"\brush\b", "rush", "Timeline", "Expedited timeline needs exact dates and priority trade-offs."),
    (r"\btbd\b", "TBD", "Timeline", "Explicitly unresolved; requires confirmation."),
    (r"\btba\b", "TBA", "Timeline", "Explicitly unresolved; requires confirmation."),

    # Scope / Quantity phrases
    (r"\bcouple\s+of\s+pages\b", "couple of pages", "Scope", "Approximate page count; needs an exact list of pages."),
    (r"\bfew\s+pages\b", "few pages", "Scope", "Exact number and names of pages are not specified."),
    (r"\bsome\s+pages\b", "some pages", "Scope", "Exact number and names of pages are not specified."),
    (r"\bseveral\s+pages\b", "several pages", "Scope", "Exact number and names of pages are not specified."),
    (r"\bfew\s+screens\b", "few screens", "Scope", "Exact number and list of screens are not specified."),
    (r"\bsome\s+screens\b", "some screens", "Scope", "Exact number and list of screens are not specified."),
    (r"\ball\s+the\s+usual\b", "all the usual", "Scope", "Assumes unstated standard features; list required items explicitly."),
    (r"\band\s+so\s+on\b", "and so on", "Scope", "Open-ended list leaves scope unbounded."),
    (r"\band\s+more\b", "and more", "Scope", "Open-ended scope; confirm exact included deliverables."),
    (r"\band\s+stuff\b", "and stuff", "Scope", "Informal open-ended phrasing; specify exact items."),
    (r"\blike\s+that\b", "like that", "Scope", "Ambiguous reference; clarify exact expectations."),
    (r"\bopen\s+to\s+ideas\b", "open to ideas", "Scope", "Creative direction is undefined; confirm constraints."),
    (r"\bwhatever\s+works\b", "whatever works", "Scope", "Decision criteria are unspecified."),
    (r"\bup\s+to\s+you\b", "up to you", "Scope", "Leaves key scope or design decisions unconfirmed."),
    (r"\byou\s+decide\b", "you decide", "Scope", "Leaves key scope or design decisions unconfirmed."),
    (r"\bsurprise\s+me\b", "surprise me", "Scope", "Subjective outcome with no acceptance criteria."),
    (r"\betc\.?(?=\s|$|[,;:!?\)])", "etc", "Scope", "Open-ended list leaves additional requirements undefined."),
    (r"\ba\s+few\b", "a few", "Scope", "Quantity is unquantified; specify an exact count."),
    (r"\bseveral\b", "several", "Scope", "Quantity is unquantified; specify an exact count."),
    (r"\bsome\b", "some", "Scope", "Unspecified quantity or subset."),
    (r"\bmany\b", "many", "Scope", "Unspecified quantity; confirm exact count or range."),
    (r"\bbasic\b", "basic", "Scope", "Definition of 'basic' varies; list required features explicitly."),
    (r"\bstandard\b", "standard", "Scope", "Standards vary by client; specify expected inclusions."),
    (r"\beverything\b", "everything", "Scope", "All-inclusive wording needs explicit boundary definition."),
    (r"\bflexible\b", "flexible", "Scope", "Boundaries and constraints are undefined."),
    (r"\bmaybe\b", "maybe", "Scope", "Tentative requirement; confirm whether in or out of scope."),
    (r"\bpossibly\b", "possibly", "Scope", "Tentative requirement; confirm whether in or out of scope."),
    (r"\bprobably\b", "probably", "Scope", "Unconfirmed expectation; clarify whether required."),
    (r"\bsimilar\b", "similar", "Scope", "Comparison lacks explicit details on what to match or change."),

    # Budget / Cost phrases
    (r"\bnot\s+too\s+expensive\b", "not too expensive", "Budget", "Relative cost expectation; needs a numeric budget range."),
    (r"\bbudget[\s-]?friendly\b", "budget-friendly", "Budget", "No concrete budget cap or currency is specified."),
    (r"\bcost[\s-]?effective\b", "cost-effective", "Budget", "Value expectation is subjective without a numeric budget."),
    (r"\blow[\s-]?cost\b", "low-cost", "Budget", "Cost limit is unspecified; provide a target budget."),
    (r"\bwithin\s+budget\b", "within budget", "Budget", "References a budget without stating the amount."),
    (r"\bminimal\s+budget\b", "minimal budget", "Budget", "No exact budget ceiling is defined."),
    (r"\bfair\s+price\b", "fair price", "Budget", "Subjective pricing term; needs a budget range."),
    (r"\baffordable\b", "affordable", "Budget", "Affordability is subjective; needs a numeric budget range."),
    (r"\bcheap\b", "cheap", "Budget", "No concrete budget range or scope trade-off is stated."),
    (r"\binexpensive\b", "inexpensive", "Budget", "No numeric budget limit is provided."),
    (r"\breasonable\b", "reasonable", "Budget", "Subjective term; confirm exact numeric range or expectations."),

    # Usability / Experience phrases
    (r"\beasy\s+to\s+use\b", "easy to use", "Usability", "Usability goal needs target users and measurable flows."),
    (r"\buser[\s-]?friendly\b", "user-friendly", "Usability", "Subjective UX goal; needs target audience and concrete usability goals."),
    (r"\bmobile[\s-]?friendly\b", "mobile-friendly", "Usability", "Needs explicit target devices, screen sizes, or breakpoints."),
    (r"\bhassle[\s-]?free\b", "hassle-free", "Usability", "Subjective experience goal without measurable criteria."),
    (r"\bfrictionless\b", "frictionless", "Usability", "Subjective experience goal; define exact user flow expectations."),
    (r"\bsimple\b", "simple", "Usability", "Subjective term; clarify minimal features, layout, and user flows."),
    (r"\beasy\b", "easy", "Usability", "Subjective usability goal; specify key tasks users must complete."),
    (r"\bintuitive\b", "intuitive", "Usability", "Subjective UX term; define target audience and key journeys."),
    (r"\bseamless\b", "seamless", "Usability", "Subjective quality term; specify required integrations and flows."),
    (r"\bsmooth\b", "smooth", "Usability", "Subjective term; clarify animation or performance expectations."),
    (r"\bresponsive\b", "responsive", "Usability", "Confirm which desktop, tablet, and mobile viewports must be supported."),
    (r"\bstraightforward\b", "straightforward", "Usability", "Clarify what content or steps should be simplified or omitted."),
    (r"\blightweight\b", "lightweight", "Usability", "Needs measurable performance or page-weight targets."),
    (r"\bfast\b", "fast", "Quality", "Performance goal lacks a measurable target (e.g., load time in seconds)."),

    # Design / Aesthetic phrases
    (r"\beye[\s-]?catching\b", "eye-catching", "Design", "Visual impact is subjective; provide style examples or brand cues."),
    (r"\bgood[\s-]?looking\b", "good-looking", "Design", "Subjective aesthetic term; provide reference designs."),
    (r"\bwell[\s-]?designed\b", "well-designed", "Design", "Subjective quality goal; share visual references or guidelines."),
    (r"\bmodern\b", "modern", "Design", "Subjective aesthetic term; clarify preferred style, colors, typography, or references."),
    (r"\bclean\b", "clean", "Design", "Subjective visual term; clarify whitespace, layout density, and color palette."),
    (r"\bnice\b", "nice", "Design", "Vague approval/aesthetic word; specify concrete look-and-feel examples."),
    (r"\bsleek\b", "sleek", "Design", "Subjective style descriptor; provide reference examples."),
    (r"\bminimal(?:ist)?\b", "minimal", "Design", "Clarify how minimal the layout, copy, and features should be."),
    (r"\bprofessional\b", "professional", "Design", "Varies by industry; clarify tone, branding, and reference sites."),
    (r"\battractive\b", "attractive", "Design", "Subjective visual term; share examples of styles you like."),
    (r"\bpolished\b", "polished", "Design", "Clarify exact finish criteria (animations, photography, typography)."),
    (r"\bstylish\b", "stylish", "Design", "Subjective aesthetic term; share reference sites or brand board."),
    (r"\bpremium\b", "premium", "Design", "Subjective brand tone; clarify imagery, typography, and finish."),
    (r"\belegant\b", "elegant", "Design", "Subjective aesthetic descriptor; provide visual references."),
    (r"\btrendy\b", "trendy", "Design", "Trends shift quickly; share specific current references."),
    (r"\bfancy\b", "fancy", "Design", "Subjective style word; confirm desired visual level."),
    (r"\bbeautiful\b", "beautiful", "Design", "Subjective visual term; share concrete examples."),
    (r"\bpretty\b", "pretty", "Design", "Subjective visual term; share concrete examples."),
    (r"\bcool\b", "cool", "Design", "Subjective tone word; clarify target audience and visual style."),
    (r"\bfresh\b", "fresh", "Design", "Subjective look-and-feel term; clarify color and layout direction."),
    (r"\baesthetic\b", "aesthetic", "Design", "Unspecified aesthetic; ask for mood board or sample sites."),
    (r"\bvibrant\b", "vibrant", "Design", "Clarify specific brand colors and contrast preferences."),
    (r"\bclassy\b", "classy", "Design", "Subjective tone descriptor; provide reference examples."),
    (r"\bstunning\b", "stunning", "Design", "Subjective visual goal without measurable criteria."),
    (r"\bcatchy\b", "catchy", "Design", "Subjective copy/visual goal; specify tone and audience."),

    # Quality / Technical phrases
    (r"\bhigh[\s-]?quality\b", "high-quality", "Quality", "Needs objective quality standards and acceptance criteria."),
    (r"\btop[\s-]?notch\b", "top-notch", "Quality", "Subjective quality term; define acceptance criteria."),
    (r"\bseo[\s-]?friendly\b", "SEO-friendly", "Quality", "Clarify required SEO scope (meta tags, sitemap, keywords, schema)."),
    (r"\bcutting[\s-]?edge\b", "cutting-edge", "Quality", "Unclear technical or visual expectation; specify requirements."),
    (r"\bfuture[\s-]?proof\b", "future-proof", "Quality", "Clarify expected growth, integrations, or maintenance horizon."),
    (r"\bscalable\b", "scalable", "Quality", "Needs expected traffic, user, or data volume targets."),
    (r"\brobust\b", "robust", "Quality", "Needs explicit reliability, uptime, or error-handling criteria."),
    (r"\bsecure\b", "secure", "Quality", "Needs explicit security/compliance standards (e.g., HTTPS, auth, OWASP)."),
    (r"\breliable\b", "reliable", "Quality", "Needs measurable uptime or SLA expectations."),
    (r"\befficient\b", "efficient", "Quality", "Needs measurable performance or workflow targets."),
    (r"\boptimized\b", "optimized", "Quality", "Clarify what metric should be optimized and its target."),
    (r"\binteractive\b", "interactive", "Quality", "Specify which elements or interactions are expected."),
    (r"\bengaging\b", "engaging", "Quality", "Define target audience action or engagement metric."),
    (r"\bdynamic\b", "dynamic", "Quality", "Clarify whether content updates require a CMS, animations, or live data."),
    (r"\bsmart\b", "smart", "Quality", "Ambiguous descriptor; specify exact functional behavior."),
    (r"\baccessible\b", "accessible", "Quality", "Confirm target accessibility standard (e.g., WCAG 2.1 AA)."),
    (r"\bbetter\b", "better", "Quality", "Comparison lacks baseline and measurable improvement criteria."),
    (r"\bbest\b", "best", "Quality", "Subjective superlative; define measurable success criteria."),
    (r"\bgreat\b", "great", "Quality", "Subjective descriptor; specify concrete expectations."),
    (r"\bgood\b", "good", "Quality", "Subjective descriptor; define acceptance criteria."),
]

_NEGATION_RE = re.compile(
    r"\b(?:no|not|don['’]t|do\s+not|without|skip|exclude|excluding|avoid|never|instead\s+of|rather\s+than)\b",
    re.IGNORECASE,
)

_IDIOM_SUPPRESS_RE = re.compile(
    r"\b(?:good\s+(?:morning|afternoon|evening|day|luck)|have\s+a\s+nice\s+day|have\s+a\s+great\s+day|best\s+(?:regards|wishes)|thank\s+you|thanks)\b",
    re.IGNORECASE,
)

_URL_OR_EMAIL_RE = re.compile(
    r"(?:https?://\S+|www\.\S+|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})",
    re.IGNORECASE,
)

_NUMERIC_PERF_FOLLOW_RE = re.compile(
    r"^\s*(?:load(?:ing)?\s+)?(?:in\s+)?(?:under|below|less\s+than|<)\s*\d+(?:\.\d+)?\s*(?:ms|s|sec|secs|seconds?)\b",
    re.IGNORECASE,
)

_MONTH_NAMES = (
    r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|"
    r"jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
)

_EXACT_DATE_RE = re.compile(
    rf"\b(?:\d{{4}}-\d{{2}}-\d{{2}}"
    rf"|\d{{1,2}}[/-]\d{{1,2}}[/-]\d{{2,4}}"
    rf"|\d{{1,2}}(?:st|nd|rd|th)?\s+{_MONTH_NAMES}(?:\s+\d{{4}})?"
    rf"|{_MONTH_NAMES}\s+\d{{1,2}}(?:st|nd|rd|th)?(?:,?\s+\d{{4}})?"
    rf"|end\s+of\s+{_MONTH_NAMES}(?:\s+\d{{4}})?)\b",
    re.IGNORECASE,
)

_TIMELINE_DURATION_RE = re.compile(
    rf"\b(?:within|in)\s+(?:\d+|{_NUMBER_WORD_PATTERN})\s+(?:business\s+)?(?:days?|weeks?|months?)\b",
    re.IGNORECASE,
)

_PAGE_COUNT_RE = re.compile(
    rf"\b(?P<count>\d+|{_NUMBER_WORD_PATTERN})[\s-]+(?P<unit>pages?|landing\s+pages?)\b",
    re.IGNORECASE,
)

_SCREEN_COUNT_RE = re.compile(
    rf"\b(?P<count>\d+|{_NUMBER_WORD_PATTERN})[\s-]+(?P<unit>screens?|views?)\b",
    re.IGNORECASE,
)

_BUDGET_RE = re.compile(
    r"(?:(?:₹|rs\.?|inr|usd|eur|gbp|\$|€|£)\s*\d[\d,]*(?:\.\d{1,2})?(?:\s*(?:-|to|–)\s*(?:₹|rs\.?|inr|usd|eur|gbp|\$|€|£)?\s*\d[\d,]*(?:\.\d{1,2})?)?"
    r"|\b\d[\d,]*(?:\.\d{1,2})?(?:\s*(?:-|to|–)\s*\d[\d,]*(?:\.\d{1,2})?)?\s*(?:usd|eur|gbp|inr|dollars?|euros?|pounds?|rupees?)\b)",
    re.IGNORECASE,
)

_CONTENT_OWNER_PATTERNS: List[str] = [
    r"\bcontent\s+owner\s*(?:is|:|-)\s*[A-Za-z][A-Za-z0-9\s.'-]{1,40}(?=[.,;\n]|$)",
    r"\b(?:we|client|i|our\s+team|marketing(?:\s+team)?|editorial(?:\s+team)?|[A-Z][a-z]+)\s+(?:will\s+)?(?:provide|supply|send|deliver|share|own|handle|write)s?\s+(?:all\s+|the\s+)?(?:copy|content|text|images?|photos?|assets?|media|branding)\b",
    r"\b(?:copy|content|text|images?|assets?)\s+(?:will\s+be\s+)?(?:provided|supplied|sent|owned|written|handled)\s+by\s+[A-Za-z][A-Za-z0-9\s.'-]{1,40}(?=[.,;\n]|$)",
]

_ACCEPTANCE_CRITERIA_PATTERNS: List[str] = [
    r"\bacceptance\s+criteria\s*(?::|-|is|are)\s*[^.\n;]+",
    r"\bdefinition\s+of\s+done\s*(?::|-|is)\s*[^.\n;]+",
    r"\b(?:done|complete|ready|accepted|sign[\s-]?off)\s+when\s+[^.\n;]+",
    r"\bsuccess\s+(?:criteria|metrics?|means)\s*(?::|-|is)?\s*[^.\n;]+",
    r"\bmust\s+(?:pass|score|achieve|load\s+in\s+under)\s+[^.\n;]+",
]

_TARGET_AUDIENCE_RE = re.compile(
    r"\b(?:target\s+audience\s*(?::|-|is)\s*|targeted\s+at\s+|aimed\s+at\s+|built\s+for\s+|designed\s+for\s+|for\s+)"
    r"(?P<audience>(?:our\s+|the\s+|a\s+|an\s+)?(?:small\s+business(?:es)?|startups?|students?|parents?|teachers?|doctors?|patients?|customers?|clients?|developers?|teams?|users?|kids?|children|seniors?|professionals?|freelancers?|agencies?|members?|shoppers?|buyers?|readers?|visitors?|tourists?|patients?|employees?|enterprise(?:\s+clients)?|b2b|b2c|[a-z]+\s+(?:owners|teams|students|customers|clients|users|buyers|professionals|businesses)))\b",
    re.IGNORECASE,
)

_BRAND_REF_RE = re.compile(
    r"(?:#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|\blike\s+https?://\S+|\blike\s+[a-z0-9-]+\.(?:com|org|net|io|co|in|dev)\b)",
    re.IGNORECASE,
)


def _mask_non_prose(text: str) -> str:
    """Replace URLs/emails/idioms with equal-length spaces to preserve offsets."""
    chars = list(text)
    for pattern in (_URL_OR_EMAIL_RE, _IDIOM_SUPPRESS_RE):
        for match in pattern.finditer(text):
            for idx in range(match.start(), match.end()):
                chars[idx] = " "
    return "".join(chars)


def _overlaps(start: int, end: int, spans: Sequence[Tuple[int, int]]) -> bool:
    return any(not (end <= s or start >= e) for s, e in spans)


def _is_negated(raw_text: str, start: int) -> bool:
    """Check whether the immediately preceding clause context negates ``start``."""
    # Look back up to 35 chars, stopping at sentence/clause delimiters.
    window_start = max(0, start - 35)
    prefix = raw_text[window_start:start]
    # Keep only text after the nearest sentence or strong clause boundary.
    parts = re.split(r"[.!?;,\n]", prefix)
    local_prefix = parts[-1] if parts else prefix
    return bool(_NEGATION_RE.search(local_prefix))


def _normalize_count_value(count_str: str, unit_str: str) -> str:
    low = count_str.lower()
    number = _WORD_NUMBERS.get(low)
    num_display = str(number) if number is not None else count_str
    clean_unit = "page" if num_display == "1" and "page" in unit_str.lower() else unit_str.lower()
    if num_display == "1" and "screen" in unit_str.lower():
        clean_unit = "screen"
    elif num_display == "1" and "view" in unit_str.lower():
        clean_unit = "view"
    elif num_display != "1" and not clean_unit.endswith("s"):
        clean_unit += "s"
    return f"{num_display} {clean_unit}"


def extract_confirmed(raw_text: str) -> Dict[str, List[Dict[str, object]]]:
    """Extract explicitly confirmed items and explicit exclusions from ``raw_text``."""
    masked = _mask_non_prose(raw_text)
    confirmed: List[Dict[str, object]] = []
    excluded: List[Dict[str, object]] = []

    # 1. Deliverables (longest/specific rules first, non-overlapping spans)
    used_deliverable_spans: List[Tuple[int, int]] = []
    seen_deliverable_values = set()
    for label, pattern in _DELIVERABLE_RULES:
        for match in re.finditer(pattern, masked, flags=re.IGNORECASE):
            s, e = match.start(), match.end()
            if _overlaps(s, e, used_deliverable_spans):
                continue
            used_deliverable_spans.append((s, e))
            negated = _is_negated(raw_text, s)
            entry: Dict[str, object] = {
                "field": "Excluded scope" if negated else "Deliverable",
                "value": label,
                "quote": raw_text[s:e],
                "start": s,
                "end": e,
                "context": find_sentence_for_span(raw_text, s, e),
                "confidence": "explicit",
                "negated": negated,
            }
            if negated:
                excluded.append(entry)
            elif label not in seen_deliverable_values:
                seen_deliverable_values.add(label)
                confirmed.append(entry)

    # 2. Explicit page count (ignores vague phrases like 'few pages')
    for match in _PAGE_COUNT_RE.finditer(masked):
        s, e = match.start(), match.end()
        confirmed.append(
            {
                "field": "Number of pages",
                "value": _normalize_count_value(match.group("count"), match.group("unit")),
                "quote": raw_text[s:e],
                "start": s,
                "end": e,
                "context": find_sentence_for_span(raw_text, s, e),
                "confidence": "explicit",
                "negated": False,
            }
        )

    # 3. Explicit screen count
    for match in _SCREEN_COUNT_RE.finditer(masked):
        s, e = match.start(), match.end()
        confirmed.append(
            {
                "field": "Number of screens",
                "value": _normalize_count_value(match.group("count"), match.group("unit")),
                "quote": raw_text[s:e],
                "start": s,
                "end": e,
                "context": find_sentence_for_span(raw_text, s, e),
                "confidence": "explicit",
                "negated": False,
            }
        )

    # 4. Exact calendar dates
    for match in _EXACT_DATE_RE.finditer(masked):
        s, e = match.start(), match.end()
        confirmed.append(
            {
                "field": "Exact deadline",
                "value": raw_text[s:e].strip(),
                "quote": raw_text[s:e],
                "start": s,
                "end": e,
                "context": find_sentence_for_span(raw_text, s, e),
                "confidence": "explicit",
                "negated": False,
            }
        )

    # 5. Explicit numeric durations (e.g., 'within 2 weeks')
    for match in _TIMELINE_DURATION_RE.finditer(masked):
        s, e = match.start(), match.end()
        confirmed.append(
            {
                "field": "Timeline",
                "value": raw_text[s:e].strip(),
                "quote": raw_text[s:e],
                "start": s,
                "end": e,
                "context": find_sentence_for_span(raw_text, s, e),
                "confidence": "explicit",
                "negated": False,
            }
        )

    # 6. Explicit budget
    for match in _BUDGET_RE.finditer(raw_text):
        s, e = match.start(), match.end()
        confirmed.append(
            {
                "field": "Budget",
                "value": raw_text[s:e].strip(),
                "quote": raw_text[s:e],
                "start": s,
                "end": e,
                "context": find_sentence_for_span(raw_text, s, e),
                "confidence": "explicit",
                "negated": False,
            }
        )

    # 7. Content owner
    used_owner_spans: List[Tuple[int, int]] = []
    for pattern in _CONTENT_OWNER_PATTERNS:
        for match in re.finditer(pattern, raw_text, flags=re.IGNORECASE):
            s, e = match.start(), match.end()
            if _overlaps(s, e, used_owner_spans):
                continue
            used_owner_spans.append((s, e))
            confirmed.append(
                {
                    "field": "Content owner",
                    "value": raw_text[s:e].strip(),
                    "quote": raw_text[s:e],
                    "start": s,
                    "end": e,
                    "context": find_sentence_for_span(raw_text, s, e),
                    "confidence": "explicit",
                    "negated": False,
                }
            )

    # 8. Acceptance criteria
    used_ac_spans: List[Tuple[int, int]] = []
    for pattern in _ACCEPTANCE_CRITERIA_PATTERNS:
        for match in re.finditer(pattern, raw_text, flags=re.IGNORECASE):
            s, e = match.start(), match.end()
            if _overlaps(s, e, used_ac_spans):
                continue
            used_ac_spans.append((s, e))
            confirmed.append(
                {
                    "field": "Acceptance criteria",
                    "value": raw_text[s:e].strip(),
                    "quote": raw_text[s:e],
                    "start": s,
                    "end": e,
                    "context": find_sentence_for_span(raw_text, s, e),
                    "confidence": "explicit",
                    "negated": False,
                }
            )

    # 9. Target audience
    seen_audiences = set()
    for match in _TARGET_AUDIENCE_RE.finditer(masked):
        audience_text = raw_text[match.start("audience"):match.end("audience")].strip()
        key = audience_text.lower()
        if key in seen_audiences:
            continue
        seen_audiences.add(key)
        s, e = match.start(), match.end()
        confirmed.append(
            {
                "field": "Target audience",
                "value": audience_text,
                "quote": raw_text[s:e],
                "start": s,
                "end": e,
                "context": find_sentence_for_span(raw_text, s, e),
                "confidence": "explicit",
                "negated": False,
            }
        )

    # 10. Explicit concrete features
    used_feature_spans: List[Tuple[int, int]] = []
    seen_features = set()
    for label, pattern in _FEATURE_RULES:
        for match in re.finditer(pattern, masked, flags=re.IGNORECASE):
            s, e = match.start(), match.end()
            if _overlaps(s, e, used_feature_spans):
                continue
            used_feature_spans.append((s, e))
            negated = _is_negated(raw_text, s)
            entry = {
                "field": "Excluded scope" if negated else "Feature",
                "value": label,
                "quote": raw_text[s:e],
                "start": s,
                "end": e,
                "context": find_sentence_for_span(raw_text, s, e),
                "confidence": "explicit",
                "negated": negated,
            }
            if negated:
                excluded.append(entry)
            elif label not in seen_features:
                seen_features.add(label)
                confirmed.append(entry)

    # 11. Platform / Technology
    seen_tech = set()
    for label, pattern in _TECH_RULES:
        match = re.search(pattern, masked, flags=re.IGNORECASE)
        if not match or label in seen_tech:
            continue
        s, e = match.start(), match.end()
        negated = _is_negated(raw_text, s)
        entry = {
            "field": "Excluded scope" if negated else "Platform / Tech",
            "value": label,
            "quote": raw_text[s:e],
            "start": s,
            "end": e,
            "context": find_sentence_for_span(raw_text, s, e),
            "confidence": "explicit",
            "negated": negated,
        }
        if negated:
            excluded.append(entry)
        else:
            seen_tech.add(label)
            confirmed.append(entry)

    # 12. Explicit design references (hex colors / reference URLs)
    for match in _BRAND_REF_RE.finditer(raw_text):
        s, e = match.start(), match.end()
        confirmed.append(
            {
                "field": "Design reference",
                "value": raw_text[s:e].strip(),
                "quote": raw_text[s:e],
                "start": s,
                "end": e,
                "context": find_sentence_for_span(raw_text, s, e),
                "confidence": "explicit",
                "negated": False,
            }
        )

    confirmed.sort(key=lambda item: (int(item["start"]), int(item["end"])))
    excluded.sort(key=lambda item: (int(item["start"]), int(item["end"])))
    return {"confirmed": confirmed, "excluded": excluded}


def extract_vague_terms(raw_text: str) -> List[Dict[str, object]]:
    """Detect vague/ambiguous terms in ``raw_text`` with context awareness."""
    masked = _mask_non_prose(raw_text)
    used_spans: List[Tuple[int, int]] = []
    findings: List[Dict[str, object]] = []

    for pattern, canonical, category, reason in _VAGUE_RULES:
        for match in re.finditer(pattern, masked, flags=re.IGNORECASE):
            s, e = match.start(), match.end()
            if _overlaps(s, e, used_spans):
                continue

            # Context check: skip 'fast' when immediately quantified (e.g. 'fast load in under 2s').
            if canonical == "fast" and _NUMERIC_PERF_FOLLOW_RE.search(raw_text[e:e + 40]):
                continue

            used_spans.append((s, e))
            negated = _is_negated(raw_text, s)
            quote = raw_text[s:e]
            findings.append(
                {
                    "term": canonical,
                    "quote": quote,
                    "category": category,
                    "reason": (
                        f"Negated subjective phrasing ('{quote}'); confirm what should be avoided instead."
                        if negated
                        else reason
                    ),
                    "start": s,
                    "end": e,
                    "context": find_sentence_for_span(raw_text, s, e),
                    "negated": negated,
                }
            )

    # Context-aware check for approximate qualifiers before numbers/dates/currency.
    approx_re = re.compile(
        r"\b(around|roughly|approximately|about)\s+(?:₹|rs\.?|inr|usd|eur|gbp|\$|€|£)?\d",
        re.IGNORECASE,
    )
    for match in approx_re.finditer(masked):
        word = match.group(1)
        s = match.start(1)
        e = match.end(1)
        if _overlaps(s, e, used_spans):
            continue
        used_spans.append((s, e))
        findings.append(
            {
                "term": word.lower(),
                "quote": raw_text[s:e],
                "category": "Scope",
                "reason": "Approximate figure; confirm exact value or acceptable min/max range.",
                "start": s,
                "end": e,
                "context": find_sentence_for_span(raw_text, s, e),
                "negated": False,
            }
        )

    findings.sort(key=lambda item: (int(item["start"]), int(item["end"])))
    return findings


def extract_all(raw_text: str) -> Dict[str, List[Dict[str, object]]]:
    """Run both confirmed-info extraction and vague-term detection."""
    extracted = extract_confirmed(raw_text)
    unclear = extract_vague_terms(raw_text)
    return {
        "confirmed": extracted["confirmed"],
        "excluded": extracted["excluded"],
        "unclear": unclear,
    }
