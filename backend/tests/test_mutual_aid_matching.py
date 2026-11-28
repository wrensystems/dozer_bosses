import pytest
from rest_framework.test import APIClient

from apps.evacuation.models import Household
from apps.mutual_aid.models import AidOffer, AidRequest, SocialMediaRecord

pytestmark = pytest.mark.django_db


def matches(kind, entry, **headers):
    response = APIClient().get(f"/api/{kind}/{entry.pk}/matches/", **headers)
    assert response.status_code == 200
    return response.json()


def match_ids(kind, entry):
    return [row["entry"]["id"] for row in matches(kind, entry)]


def test_general_offers_can_match_multiple_requests_but_direct_offers_only_match_their_target():
    household = Household.objects.create()
    first = AidRequest.objects.create(primary_aid_type="transportation", household=household)
    second = AidRequest.objects.create(primary_aid_type="transportation")
    unrelated = AidRequest.objects.create(primary_aid_type="water")
    general = AidOffer.objects.create(primary_aid_type="transportation")
    direct = AidOffer.objects.create(primary_aid_type="transportation", aid_request=first)
    own = AidOffer.objects.create(primary_aid_type="transportation", household=household)
    wrong_category = AidOffer.objects.create(primary_aid_type="water", aid_request=first)

    assert set(match_ids("requests", first)) == {general.pk, direct.pk}
    assert set(match_ids("requests", second)) == {general.pk, own.pk}
    assert match_ids("requests", unrelated) == []
    assert set(match_ids("offers", general)) == {first.pk, second.pk}
    assert match_ids("offers", direct) == [first.pk]
    assert match_ids("offers", own) == [second.pk]
    assert match_ids("offers", wrong_category) == []


def test_selected_categories_and_legacy_groups_rank_ahead_of_inferred_needs_in_both_directions():
    request = AidRequest.objects.create(
        primary_aid_type="medication", aid_types=["medication", "internet_access"],
        description="Also looking for bottled water.",
    )
    water = AidOffer.objects.create(primary_aid_type="water")
    medication = AidOffer.objects.create(primary_aid_type="chronic_care_medication")
    multi = AidOffer.objects.create(primary_aid_type="food", aid_types=["food", "internet_access"])
    AidRequest.objects.create(primary_aid_type="food")
    food_water_request = AidRequest.objects.create(primary_aid_type="food_water")
    AidOffer.objects.create(primary_aid_type="food")

    result = matches("requests", request)
    ids = [row["entry"]["id"] for row in result]
    assert set(ids[:2]) == {multi.pk, medication.pk}
    assert ids[2:] == [water.pk]
    assert "water" in " ".join(result[2]["reasons"]).lower()
    assert match_ids("offers", water) == [food_water_request.pk, request.pk]


def test_other_alone_does_not_suggest_unrelated_offers():
    request = AidRequest.objects.create(primary_aid_type="other", description="Found a bicycle lock.")
    offer = AidOffer.objects.create(primary_aid_type="other", description="I have theatre tickets.")
    assert match_ids("requests", request) == []
    assert match_ids("offers", offer) == []


def test_reverse_ranking_uses_assigned_priority_then_coarse_proximity_then_id():
    offer = AidOffer.objects.create(primary_aid_type="gas", latitude=53.51, longitude=-113.52)
    unreviewed = AidRequest.objects.create(primary_aid_type="gas", description="Urgently need gas.")
    missing_location = AidRequest.objects.create(primary_aid_type="gas", priority="medium")
    far = AidRequest.objects.create(
        primary_aid_type="gas", priority="medium", latitude=53.98, longitude=-114.12,
    )
    # Both round to the same public point. Even though the second is privately closer,
    # only the stable ID tie-breaker may distinguish them.
    near_first = AidRequest.objects.create(
        primary_aid_type="gas", priority="medium", latitude=53.46, longitude=-113.46,
    )
    near_second = AidRequest.objects.create(
        primary_aid_type="gas", priority="medium", latitude=53.514, longitude=-113.523,
    )
    high = AidRequest.objects.create(primary_aid_type="gas", priority="high")
    expected = [high.pk, near_first.pk, near_second.pk, far.pk, missing_location.pk, unreviewed.pk]
    assert match_ids("offers", offer) == expected
    assert match_ids("offers", offer) == expected


def test_capacity_and_availability_determine_which_offers_can_be_suggested():
    request = AidRequest.objects.create(primary_aid_type="transportation")
    arranged = AidOffer.objects.create(primary_aid_type="transportation", capacity=None)
    immediate = AidOffer.objects.create(
        primary_aid_type="transportation", availability="available_now", capacity=1,
    )
    full = AidOffer.objects.create(primary_aid_type="transportation", capacity=0, aid_request=request)
    unavailable = AidOffer.objects.create(primary_aid_type="transportation", availability="unavailable")

    assert match_ids("requests", request) == [immediate.pk, arranged.pk]
    assert match_ids("offers", full) == []
    assert match_ids("offers", unavailable) == []


def test_demonstration_records_never_participate_on_either_side():
    source = SocialMediaRecord.objects.create(
        record_id="r_0000000000000001", direction="both", primary_aid_type="food",
        paraphrase_withheld=False, is_organised_effort=False, mentions_animals=False,
    )
    demo_request = AidRequest.objects.create(primary_aid_type="food", source_record=source, is_demonstration=True)
    demo_offer = AidOffer.objects.create(primary_aid_type="food", source_record=source, is_demonstration=True)
    live_request = AidRequest.objects.create(primary_aid_type="food")
    live_offer = AidOffer.objects.create(primary_aid_type="food")

    assert match_ids("requests", demo_request) == []
    assert match_ids("offers", demo_offer) == []
    assert match_ids("requests", live_request) == [live_offer.pk]
    assert match_ids("offers", live_offer) == [live_request.pk]


def test_matches_return_public_entries_and_leave_the_underlying_records_untouched():
    household = Household.objects.create()
    provider = Household.objects.create()
    request = AidRequest.objects.create(
        primary_aid_type="accommodation", household=household,
        community="Private pickup point", latitude=53.54321, longitude=-113.49765,
    )
    offer = AidOffer.objects.create(
        primary_aid_type="accommodation", household=provider, latitude=53.54987, longitude=-113.49555,
    )
    before_request = AidRequest.objects.values().get()
    before_offer = AidOffer.objects.values().get()
    client = APIClient()
    for kind, candidate_kind, source, candidate_owner in (
        ("requests", "offers", request, provider),
        ("offers", "requests", offer, household),
    ):
        public_entry = client.get(f"/api/{candidate_kind}/").json()[0]
        result = matches(kind, source)
        assert result == matches(kind, source, HTTP_X_HOUSEHOLD_TOKEN=str(candidate_owner.access_token))
        assert result == matches(kind, source, HTTP_AUTHORIZATION="Token stale")
        [match] = result
        assert set(match) == {"entry", "reasons"}
        assert match["entry"] == public_entry
        assert match["reasons"] and all(isinstance(reason, str) and reason.strip() for reason in match["reasons"])
        for secret in ("Private pickup point", "53.54321", "-113.49555", str(household.access_token)):
            assert secret not in str(match)
        assert {
            "household", "access_token", "can_edit", "can_set_priority", "asked_offer_ids", "interested_request_ids",
        }.isdisjoint(match["entry"])

    assert AidRequest.objects.values().get() == before_request
    assert AidOffer.objects.values().get() == before_offer
    assert not offer.interested_requests.exists()


@pytest.mark.parametrize("kind", ["requests", "offers"])
def test_unknown_match_source_returns_404(kind):
    assert APIClient().get(f"/api/{kind}/12345/matches/").status_code == 404


def test_automatic_priority_edits_reorder_reverse_matches_and_change_public_filters():
    household = Household.objects.create()
    resident = APIClient(HTTP_X_HOUSEHOLD_TOKEN=str(household.access_token))
    public = APIClient()
    offer = AidOffer.objects.create(primary_aid_type="gas")
    steady = AidRequest.objects.create(primary_aid_type="gas", priority="medium")
    created = resident.post("/api/requests/", {
        "primary_aid_type": "gas", "description": "We need gas immediately."
    }, format="json")
    assert created.status_code == 201
    changing_id = created.json()["id"]
    assert match_ids("offers", offer) == [changing_id, steady.pk]
    assert public.get("/api/requests/", {"priority": "high"}).json() == [created.json()]

    updated = resident.patch(
        f"/api/requests/{changing_id}/", {"description": "We need gas next week."}, format="json"
    )
    assert updated.status_code == 200
    assert updated.json()["priority"] == "low"
    assert match_ids("offers", offer) == [steady.pk, changing_id]
    assert public.get("/api/requests/", {"priority": "high"}).json() == []
    assert public.get("/api/requests/", {"priority": "low"}).json() == [updated.json()]


def test_potential_coverage_combines_complementary_offers_and_tracks_withdrawals():
    request = AidRequest.objects.create(
        primary_aid_type="other", description="Need water, medication and a ride today.",
    )
    AidOffer.objects.create(primary_aid_type="water")
    driver = AidOffer.objects.create(primary_aid_type="transportation")
    endpoint = f"/api/requests/{request.pk}/matches/?coverage=1"
    client = APIClient()
    result = client.get(endpoint).json()
    assert len(result["matches"]) == 2
    assert result["coverage"] == {"covered": ["transportation", "water"], "unmatched": ["medication"]}
    driver.availability = "unavailable"
    driver.save()
    assert client.get(endpoint).json()["coverage"] == {
        "covered": ["water"], "unmatched": ["medication", "transportation"],
    }
