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
