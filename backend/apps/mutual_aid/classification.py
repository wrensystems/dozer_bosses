"""Deterministic suggestions for submitted mutual aid requests."""

import re


# Broad categories used by the historical dataset and some submitted entries.
CATEGORY_GROUPS = {"food_water": ("food", "water"), "chronic_care_medication": ("medication",)}


def _words(alternatives):
    return re.compile(rf"\b(?:{alternatives})\b")


_CATEGORY_TERMS = {
    "food": _words(r"food|meals?|groceries|grocery|baby formula"),
    "water": _words(r"water"),
    "bathroom_access": _words(r"bathrooms?|washrooms?|restrooms?|toilets?|showers?"),
    "internet_access": _words(r"internet|wi[ -]?fi|hotspot"),
    "accommodation": _words(r"shelter|accommodations?|lodging|(?:place|somewhere) to (?:stay|sleep)"),
    "gas": _words(r"gas|gasoline|petrol|diesel|fuel"),
    "transportation": _words(r"rides?|transportation|transport|lift|shuttle|bus fare"),
    "medication": _words(r"medications?|medicines?|prescriptions?|insulin|inhalers?"),
    "animal_care": _words(r"(?:pet|animal|livestock) (?:care|boarding|food|shelter)|veterinary care"),
    "medical_health": _words(r"medical (?:care|attention|supplies)|first aid"),
    "supplies_goods": _words(r"diapers|toiletries|blankets|clothing"),
    "volunteer_labour": _words(r"volunteers?|volunteer labour"),
    "equipment_tools": _words(r"tools|generators?"),
    "emotional_social_support": _words(r"emotional support|counselling|counseling"),
    "financial_donation": _words(r"financial (?:donations?|assistance)|cash donations?"),
    "in_kind_donation": _words(r"in[- ]kind donations?"),
    "information_navigation": _words(r"evacuation information|road closure updates"),
    "employment": _words(r"employment|job openings?"),
}

# Keep a negation with its list of needs, but allow a new, affirmative request.
_CLAUSE_BREAK = re.compile(
    r"[.!?;\n]|\b(?:but|however|instead)\b"
    r"|(?:,|\band\b)\s*(?=(?:(?:i|we) )?(?:need|require|want|don't|do not|not|might|may|maybe)\b)"
)
_UNCERTAIN = _words(
    r"if(?! (?:possible|available|you can)\b)|whether|maybe|possibly|perhaps|might"
    r"|may (?:need|be)|could be|unsure|unclear|not sure"
    r"|is (?:it|this|that) urgent"
)
_DISMISSED = _words(
    r"(?:don't|doesn't|do not|does not|no longer) (?:need|require|want)"
    r"|no need|(?:not|isn't|aren't) (?:needed|required|requesting|looking for)|(?:already|have) enough"
    r"|no [\w -]+ (?:needed|required)|already (?:have|arranged|working|resolved)"
    r"|(?:we|i) have (?:food|water|shelter|a ride)|^not (?!(?:urgent|until|enough)\b)\w+"
    r"|yesterday|last (?:week|night)|used to need"
)

_IMMEDIATE = _words(
    r"urgent(?:ly)?(?! care)|immediately|immediate (?:help|assistance|danger|need)"
    r"|right now|right away|asap|as soon as possible|life[- ]threatening|this is an emergency"
)
_NEAR_TERM = _words(r"today|tonight|tomorrow|this (?:morning|afternoon|evening)")
_FLEXIBLE = _words(
    r"can wait|no (?:rush|hurry)|not urgent|isn't urgent|non[- ]urgent|whenever"
    r"|next (?:week|month)|timing is flexible"
)
_NEGATED_TIME = re.compile(
    r"\b(?:(?:not|isn't|wasn't)(?: very| particularly| in| in any)?|never|no(?: longer)?"
    r"|(?:can't|cannot|can not) wait (?:until|for)) $"
)

_EXPLANATIONS = {
    "high": "The description explicitly asks for immediate help or describes immediate danger.",
    "medium": "The description indicates that help is needed today or tomorrow.",
    "low": "The description indicates that help can wait or is needed later.",
    "unclassified": "The description gives no clear timeframe for assistance.",
}


def _suggest_priority(clauses):
    signals = set()
    for clause in clauses:
        for priority, terms in (("low", _FLEXIBLE), ("high", _IMMEDIATE), ("medium", _NEAR_TERM)):
            if any(not _NEGATED_TIME.search(clause[:match.start()]) for match in terms.finditer(clause)):
                signals.add(priority)
            # Consume each cue so “not urgent” does not also trigger “urgent”.
            clause = terms.sub(" ", clause)

    if "low" in signals and len(signals) > 1:
        return "unclassified", "The description gives mixed signals about when help is needed."
    priority = next((level for level in ("high", "medium", "low") if level in signals), "unclassified")
    return priority, _EXPLANATIONS[priority]


def classify_request(description, selected_categories):
    """Return additional categories and an advisory priority from the public description."""
    text = description.casefold().replace("’", "'")
    fragments = (" ".join(part.split()) for part in _CLAUSE_BREAK.split(text))
    clauses = [
        part for part in fragments
        if part and not _UNCERTAIN.search(part) and not _DISMISSED.search(part)
    ]
    covered = set(selected_categories)
    for group, members in CATEGORY_GROUPS.items():
        if group in covered:
            covered.update(members)
    inferred = [
        category for category, terms in _CATEGORY_TERMS.items()
        if category not in covered and any(terms.search(clause) for clause in clauses)
    ]
    priority, explanation = _suggest_priority(clauses)
    return {
        "inferred_aid_types": inferred,
        "suggested_priority": priority,
        "priority_explanation": explanation,
    }
