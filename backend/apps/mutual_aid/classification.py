"""Deterministic suggestions for submitted mutual aid requests."""

import re


# Broad categories used by the historical dataset and some submitted entries.
CATEGORY_GROUPS = {"food_water": ("food", "water"), "chronic_care_medication": ("medication",)}


def _words(alternatives):
    return re.compile(rf"\b(?:{alternatives})\b")


_MEDICATION = r"(?:medications?|medicines?|meds|prescriptions?|insulin|inhalers?)"
_CANNOT_EVACUATE = r"(?:can't|cannot|unable to) evacuate"
_CATEGORY_TERMS = {
    "food": _words(r"food|meals?|groceries|grocery|baby formula|(?:nothing|something) to eat|empty pantry"),
    "water": _words(r"water|(?:nothing|something safe) to drink|drinking supply"),
    "bathroom_access": _words(
        r"bathrooms?|washrooms?|restrooms?|toilets?|showers?|(?:place|somewhere) to wash up"
    ),
    "internet_access": _words(
        r"internet|wi[ -]?fi|hotspots?|(?:no way to|can't|cannot|need to) get online|"
        r"(?:no|without) (?:cell service|mobile data)"
    ),
    "accommodation": _words(
        r"shelter|accommodations?|lodging|(?:place|somewhere|nowhere) to (?:stay|sleep|spend the night)"
        r"|roof over (?:our|my) heads?|sleeping in (?:our|my|the) car"
    ),
    "gas": _words(r"gas|gasoline|petrol|diesel|fuel|(?:empty tank|tank is empty|tank is on empty)"),
    "transportation": _words(
        r"(?<!to )rides?|transportation|transport|lift|shuttle|bus fare|pick(?:up| (?:me|us) up)"
        r"|(?:no|without a) (?:car|vehicle)|stranded|no way to (?:leave|get (?:there|out)|evacuate)"
        rf"|{_CANNOT_EVACUATE}"
    ),
    "medication": _words(_MEDICATION),
    "animal_care": _words(
        r"(?:pet|animal|livestock|dog|cat) (?:care|boarding|food|shelter)|veterinary care"
        r"|(?:board|foster|look after|care for|watch) (?:my|our|the) (?:dogs?|cats?|pets?|livestock)"
    ),
    "medical_health": _words(r"medical (?:care|attention|supplies)|first aid"),
    "supplies_goods": _words(r"diapers|toiletries|blankets|clothing|change of clothes"),
    "volunteer_labour": _words(r"volunteers?|volunteer labour|help (?:moving|loading|unloading)"),
    "equipment_tools": _words(r"tools|generators?|chainsaws?|shovels?"),
    "emotional_social_support": _words(r"emotional support|counselling|counseling|someone to talk to"),
    "financial_donation": _words(r"financial (?:donations?|assistance)|cash donations?|help paying for"),
    "in_kind_donation": _words(r"in[- ]kind donations?"),
    "information_navigation": _words(r"evacuation (?:information|routes?)|road closure updates"),
    "employment": _words(r"employment|job openings?|looking for (?:a job|work)"),
}

# Keep lists together while allowing a fresh request after a denial.
_CLAUSE_BREAK = re.compile(
    r"[.!?;\n]|\b(?:but|however|instead)\b"
    r"|(?:,|\band\b)\s*(?=(?:(?:i|we) )?(?:need|require|want|don't|do not|not|might|may|maybe)\b)"
)
_UNCERTAIN = _words(
    r"if(?! (?:possible|available|you can)\b)|whether|maybe|possibly|perhaps|might"
    r"|may (?:need|be)|could (?:be|need|run out)|unsure|unclear|not sure|(?:don't|do not) think"
    r"|in case|(?:planning|preparing) for|(?:sign|leaflet|poster) says"
    r"|is (?:it|this|that) urgent|is (?:there|anyone in) (?:any )?immediate danger"
)
_DISMISSED = _words(
    r"(?:don't|doesn't|do not|does not|no longer) (?:need|require|want)"
    r"|no need|(?:not|isn't|aren't) (?:needed|required|requesting|looking for)|(?:already|have) enough"
    r"|no [\w -]+ (?:needed|required)|already (?:have|arranged|found|working|resolved)"
    r"|(?:we|i) have (?:food|water|shelter|a ride)"
    r"|^not (?!(?:urgent|until|enough|able to)\b)\w+"
    r"|yesterday|last (?:week|night)|used to need"
)

_IMMEDIATE = _words(
    r"urgent(?:ly)?(?! care)|immediately|immediate (?:help|assistance|need)"
    r"|right now|right away|asap|as soon as possible|this is an emergency"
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

# These are descriptions of loss of access, not deductions from medical symptoms.
_ESSENTIAL_MED = (
    r"(?:(?:my|our|the|their) )?(?:(?:essential|critical|prescribed|daily|regular) )?"
    + _MEDICATION
)
_DEPLETED_MEDICATION = _words(
    rf"(?:we|i) have no {_ESSENTIAL_MED}(?=$|[,.])|"
    rf"(?<!running )out of {_ESSENTIAL_MED}|(?:no more|without) {_ESSENTIAL_MED}|no {_ESSENTIAL_MED} (?:left|remaining)"
    rf"|{_ESSENTIAL_MED} (?:has |have |is |are )?(?:run out|ran out|all gone|gone)"
)
_STRANDED = _words(rf"stranded|no way to (?:leave|get out|evacuate)|{_CANNOT_EVACUATE}")
_EVACUATION = _words(r"evacuat(?:e|ing|ion)|evacuees?")
_DWINDLING_MEDICATION = _words(
    rf"(?:running out of|running low on|last dose of) {_ESSENTIAL_MED}"
)
_DANGER = _words(
    r"immediate danger|immediate threat to (?:life|safety)|life[- ]threatening (?:emergency|danger|situation)"
    r"|(?:my|our|their) (?:life is|lives are) in danger|trapped (?:by (?:the )?(?:fire|flames)|in (?:a |the )?burning \w+)"
    r"|(?:my|our|this|the) (?:house|home|building) is on fire"
    r"|(?:the )?(?:fire|flames) (?:is |are )?blocking (?:my|our|the) only (?:exit|way out)"
)
_CONTEXT_CUE = (
    r"(?:immediate (?:danger|threat)|life[- ]threatening|stranded|trapped|out of|without|run out"
    r"|running (?:out|low)|on (?:my |our )?last dose)"
)
_NONCURRENT = _words(
    r"no longer|(?:no one|nobody)(?: is|'s) in (?:any )?immediate danger"
    rf"|(?:was|were|previously|not|never|no|isn't|aren't|wasn't|weren't|haven't|hasn't|didn't|"
    rf"did not|will|would|about to|going to|nearly|almost) (?:in |an? |any |yet ){{0,2}}{_CONTEXT_CUE}"
)
# A later, explicit resolution retires earlier statements about the same need.
_DENIED_RESOLUTION = _words(r"not|don't|didn't|haven't|hasn't|isn't|aren't|wasn't|weren't|never")
_RESOLUTIONS = (
    (_words(r"(?:have|got|received|picked up) (?:a |the |my |our )?refill|prescription (?:was |is )?refilled"),
     _CATEGORY_TERMS["medication"]),
    (_words(r"(?:found|got|arranged) (?:a |our )?ride|picked us up"), _CATEGORY_TERMS["transportation"]),
    (_words(r"(?:safe now|now safe|got out safely|evacuated safely)"), _DANGER),
)


_EXPLANATIONS = {
    "high": "The description explicitly asks for immediate help or describes immediate danger.",
    "medium": "The description indicates that help is needed today or tomorrow.",
    "low": "The description indicates that help can wait or is needed later.",
    "unclassified": "The description gives no clear timeframe for assistance.",
}


def _current_clauses(text):
    clauses = []
    resolved = set()
    for part in reversed(_CLAUSE_BREAK.split(text)):
        clause = " ".join(part.split())
        if not clause or _UNCERTAIN.search(clause):
            continue
        resolutions = {topic for cue, topic in _RESOLUTIONS if cue.search(clause)}
        if resolutions and not _DENIED_RESOLUTION.search(clause):
            resolved.update(resolutions)
            continue
        if _DISMISSED.search(clause) or _NONCURRENT.search(clause):
            continue
        if not any(topic.search(clause) for topic in resolved):
            clauses.append(clause)
    return list(reversed(clauses))


def _suggest_priority(clauses):
    signals = set()
    danger = any(_DANGER.search(clause) for clause in clauses)
    depleted = any(_DEPLETED_MEDICATION.search(clause) for clause in clauses)
    dwindling = any(_DWINDLING_MEDICATION.search(clause) for clause in clauses)
    # An evacuation and the inability to leave may be stated in adjacent sentences.
    stranded = any(
        _STRANDED.search(clause)
        and any(_EVACUATION.search(nearby) for nearby in clauses[max(0, i - 1):i + 2])
        for i, clause in enumerate(clauses)
    )
    for clause in clauses:
        for priority, terms in (("low", _FLEXIBLE), ("high", _IMMEDIATE), ("medium", _NEAR_TERM)):
            if any(not _NEGATED_TIME.search(clause[:match.start()]) for match in terms.finditer(clause)):
                signals.add(priority)
            # Consume each cue so “not urgent” does not also trigger “urgent”.
            clause = terms.sub(" ", clause)

    if dwindling:
        signals.add("medium")
    if danger or depleted or stranded:
        signals.add("high")
    if "low" in signals and len(signals) > 1:
        return "unclassified", "The description gives mixed signals about when help is needed.", danger
    if depleted and not danger:
        return "high", "The description reports that a medication supply has run out.", False
    if stranded and not danger:
        return "high", "The description reports a lack of transportation during an evacuation.", False
    priority = next((level for level in ("high", "medium", "low") if level in signals), "unclassified")
    if dwindling and priority == "medium":
        return priority, "The description reports a dwindling medication supply.", False
    return priority, _EXPLANATIONS[priority], danger


def classify_request(description, selected_categories):
    """Return additional categories and advisory guidance from the public description."""
    text = description.casefold().replace("’", "'")
    clauses = _current_clauses(text)
    covered = set(selected_categories)
    for group, members in CATEGORY_GROUPS.items():
        if group in covered:
            covered.update(members)
    inferred = [
        category for category, terms in _CATEGORY_TERMS.items()
        if category not in covered and any(terms.search(clause) for clause in clauses)
    ]
    priority, explanation, danger = _suggest_priority(clauses)
    return {
        "inferred_aid_types": inferred,
        "suggested_priority": priority,
        "priority_explanation": explanation,
        "emergency_guidance": danger,
    }
