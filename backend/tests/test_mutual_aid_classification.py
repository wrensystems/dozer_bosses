import pytest

from apps.mutual_aid.classification import classify_request


def test_inferring_multiple_needs_preserves_explicit_selections():
    selected = ["other", "water"]
    description = "Need DRINKING water, a ride and a place to stay tonight."

    result = classify_request(description, selected)

    assert result["inferred_aid_types"] == ["accommodation", "transportation"]
    assert result["suggested_priority"] == "medium"
    assert selected == ["other", "water"]
    assert classify_request(description, selected) == result


def test_legacy_selections_cover_their_live_subcategories():
    description = "Need meals, water, a prescription refill and a washroom."
    result = classify_request(description, ["food_water", "chronic_care_medication"])
    assert result["inferred_aid_types"] == ["bathroom_access"]


@pytest.mark.parametrize(
    ("description", "expected"),
    [
        ("Looking for Wi-Fi, gasoline and insulin.", ["internet_access", "gas", "medication"]),
        ("Need groceries, bottled water and pet boarding.", ["food", "water", "animal_care"]),
        ("We don’t need food or water, but we need a ride.", ["transportation"]),
        ("We have food and water, but need a ride.", ["transportation"]),
        ("Need a ride, not a shelter.", ["transportation"]),
        ("Need water, not food.", ["water"]),
        ("We need water if possible.", ["water"]),
        ("Maybe a shelter tomorrow. We need a toilet.", ["bathroom_access"]),
        ("We have no drinking water.", ["water"]),
        ("No ride needed. Our internet is already working.", []),
        ("Food isn't needed anymore.", []),
        ("The waterfront foodcourt is beside the gaslight.", []),
    ],
)
def test_extra_categories_require_affirmative_word_matches(description, expected):
    assert classify_request(description, [])["inferred_aid_types"] == expected


@pytest.mark.parametrize(
    ("description", "priority"),
    [
        ("We need a ride immediately.", "high"),
        ("Need food today.", "medium"),
        ("Delivery can wait until next week.", "low"),
        ("Need water, no rush.", "low"),
        ("Need shelter. This is not urgent.", "low"),
        ("Could be urgent. We are still checking.", "unclassified"),
        ("If we need a ride immediately, we will ask.", "unclassified"),
        ("Yesterday we urgently needed a ride. Still need groceries.", "unclassified"),
        ("We may be in urgent need. We'll confirm later.", "unclassified"),
        ("Help is not needed right now.", "unclassified"),
        ("There is no immediate danger.", "unclassified"),
        ("Not until tomorrow, please.", "medium"),
        ("Delivery no later than tomorrow, please.", "medium"),
        ("We can't wait until next week.", "unclassified"),
        ("We don't need help immediately.", "unclassified"),
        ("Is this urgent?", "unclassified"),
        ("Need the emergency shelter's address.", "unclassified"),
        ("Need groceries.", "unclassified"),
        ("", "unclassified"),
        ("Need water immediately but also say it can wait.", "unclassified"),
    ],
)
def test_priority_needs_clear_timing_independent_of_selected_category(description, priority):
    result = classify_request(description, ["medication"])
    assert result["suggested_priority"] == priority
    assert result["priority_explanation"].strip()


def test_explanation_does_not_repeat_free_text():
    result = classify_request("Need water right now for resident Example Name.", ["water"])
    assert result["suggested_priority"] == "high"
    assert "Example Name" not in result["priority_explanation"]


@pytest.mark.parametrize(
    ("description", "expected"),
    [
        ("Nothing to eat and nothing to drink.", ["food", "water"]),
        ("No way to get online or charge my phone.", ["internet_access"]),
        ("Our gas tank is empty and we have nowhere to sleep.", ["accommodation", "gas"]),
        ("Can someone pick us up? We need somewhere to wash up.", ["bathroom_access", "transportation"]),
        ("Can someone look after our dog while we evacuate?", ["animal_care"]),
        ("I need somewhere to board my cat.", ["animal_care"]),
        ("Need to refill my meds.", ["medication"]),
        ("We don't have a ride or a place to sleep.", ["accommodation", "transportation"]),
        ("We have food, but not enough water.", ["water"]),
        ("Where can we find road closure updates?", ["information_navigation"]),
        ("Our dog likes to ride in the car. We have already found a ride.", []),
    ],
)
def test_indirect_needs_and_deprivation(description, expected):
    assert classify_request(description, [])["inferred_aid_types"] == expected


@pytest.mark.parametrize(
    ("description", "priority", "guidance"),
    [
        ("I ran out of insulin.", "high", False),
        ("We have no essential medication left.", "high", False),
        ("We have no insulin.", "high", False),
        ("Nobody is in immediate danger.", "unclassified", False),
        ("We don't think our house is on fire.", "unclassified", False),
        ("My daily meds have run out.", "high", False),
        ("I am running low on insulin.", "medium", False),
        ("I haven't run out of insulin.", "unclassified", False),
        ("I'm not out of my insulin.", "unclassified", False),
        ("If I run out of insulin I'll need a ride.", "unclassified", False),
        ("We were out of insulin yesterday but have a refill now.", "unclassified", False),
        ("Stranded during evacuation, please pick us up.", "high", False),
        ("Our family is stranded and cannot evacuate.", "high", False),
        ("We were stranded during the evacuation but are safe now.", "unclassified", False),
        ("Someone could be stranded during an evacuation.", "unclassified", False),
        ("We need groceries ASAP.", "high", False),
        ("Our family is in immediate danger.", "high", True),
        ("This is a life-threatening emergency.", "high", True),
        ("We are trapped by the fire.", "high", True),
        ("We are not trapped by the fire.", "unclassified", False),
        ("No one is in immediate danger.", "unclassified", False),
        ("We are no longer in immediate danger.", "unclassified", False),
        ("What if someone is in immediate danger?", "unclassified", False),
        ("We were in immediate danger but we're safe now.", "unclassified", False),
        ("Need an emergency shelter and a first aid kit.", "unclassified", False),
        ("I'm in pain and feel dizzy.", "unclassified", False),
        ("Out of insulin, but we can wait until next week.", "unclassified", False),
    ],
)
def test_urgency_from_current_explicit_circumstances(description, priority, guidance):
    result = classify_request(description, [])
    assert result["suggested_priority"] == priority
    assert result["emergency_guidance"] is guidance


@pytest.mark.parametrize(
    ("description", "priority", "guidance"),
    [
        ("Our house is on fire.", "high", True),
        ("The fire is blocking our only exit.", "high", True),
        ("There is no immediate threat to life.", "unclassified", False),
        ("I am not without my medication.", "unclassified", False),
        ("We ran out of insulin but have a refill now.", "unclassified", False),
        ("We are stranded. We need to evacuate.", "high", False),
        ("I am running out of my insulin.", "medium", False),
        ("I'm on my last dose of essential medication.", "medium", False),
        ("Our house is not on fire.", "unclassified", False),
        ("Our house was on fire but we're safe now.", "unclassified", False),
        ("The fire is blocking our only exit. We got out safely.", "unclassified", False),
        ("How do we prepare in case our house is on fire?", "unclassified", False),
        ("We are stranded during an evacuation. We found a ride.", "unclassified", False),
    ],
)
def test_wildfire_context_and_resolved_cues(description, priority, guidance):
    result = classify_request(description, [])
    assert result["suggested_priority"] == priority
    assert result["emergency_guidance"] is guidance


def test_context_priorities_explain_the_actual_reason():
    depleted = classify_request("I have run out of my insulin.", [])
    stranded = classify_request("Stranded while evacuating, we have no way to leave.", [])
    assert "medication" in depleted["priority_explanation"]
    assert "evacuat" in stranded["priority_explanation"]


def test_unsuccessful_refill_does_not_resolve_depletion():
    result = classify_request("I am out of insulin. I don't have a refill.", [])
    assert result["suggested_priority"] == "high"
    assert result["inferred_aid_types"] == ["medication"]


def test_preparedness_and_quoted_signage_do_not_trigger_emergency_guidance():
    for text in ("We are planning for immediate danger.", "The sign says 'immediate danger'."):
        assert classify_request(text, [])["emergency_guidance"] is False


def test_evacuation_without_transport_is_a_transportation_need():
    result = classify_request("We cannot evacuate.", [])
    assert result["suggested_priority"] == "high"
    assert result["inferred_aid_types"] == ["transportation"]


def test_negated_safety_does_not_resolve_a_current_threat():
    result = classify_request("Our home is on fire. We aren't safe now.", [])
    assert result["emergency_guidance"] is True


def test_contracted_denial_of_danger_does_not_trigger_guidance():
    result = classify_request("No one's in immediate danger.", [])
    assert result["emergency_guidance"] is False
