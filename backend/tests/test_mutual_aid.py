import csv
from collections import Counter
from datetime import date
from io import StringIO

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import IntegrityError, transaction

from apps.mutual_aid.models import AidOffer, AidRequest, SocialMediaRecord

pytestmark = pytest.mark.django_db


@pytest.fixture
def dataset(tmp_path):
    def write(*rows):
        records = [
            {
                "record_id": f"r_{number:016x}",
                "coding_tier": "coded",
                "event_id": "ab_2024_jasper",
                "event_basis": "confirmed_by_content",
                "province": "AB",
                "platform": "reddit",
                "source_type": "reddit_comment",
                "source_name": "r/jasper",
                "date": "2024-07-26",
                "date_week": "2024-W30",
                "origin_region": "jasper",
                "destination_region": "edmonton",
                "region_evidence": "jasper:2|edmonton:1",
                "keyword_groups": "accommodation|transportation",
                "engagement_bucket": "1-5",
                "engagement_replies_bucket": "unknown",
                "text_length_bucket": "short",
                "generalisation": "none",
                "paraphrase_withheld": "False",
                "direction": "request",
                "primary_aid_type": "accommodation",
                "aid_types": "accommodation|transportation",
                "actor_type": "individual",
                "beneficiary": "evacuees_general",
                "is_organised_effort": "False",
                "mentions_animals": "True",
                "urgency": "immediate",
                "confidence": "medium",
                "paraphrase": "An evacuee asks for somewhere to stay.",
                **overrides,
            }
            for number, overrides in enumerate(rows, start=1)
        ]
        fields = list(dict.fromkeys(field for record in records for field in record))
        path = tmp_path / "historical release.csv"
        with path.open("w", encoding="utf-8-sig", newline="") as stream:
            writer = csv.DictWriter(stream, fields)
            writer.writeheader()
            writer.writerows(records)
        return path

    return write


def ingest(path):
    call_command("ingest_mutual_aid", str(path), stdout=StringIO())


def test_import_normalizes_fields_and_projects_only_requests_and_offers(dataset):
    path = dataset(
        {},
        {"urgency": "short_term"},
        {"urgency": "ongoing_recovery"},
        {"urgency": "not_applicable"},
        {"direction": "offer", "urgency": "short_term"},
        {"direction": "both"},
        {"direction": "reports_on_aid"},
        {"direction": "coordination"},
    )
    ingest(path)

    assert Counter(SocialMediaRecord.objects.values_list("direction", flat=True)) == {
        "request": 4,
        "offer": 1,
        "both": 1,
        "reports_on_aid": 1,
        "coordination": 1,
    }
    assert Counter(AidRequest.objects.values_list("priority", flat=True)) == {
        "high": 1,
        "medium": 1,
        "low": 1,
        "unclassified": 1,
    }
    record = SocialMediaRecord.objects.get(record_id="r_0000000000000001")
    assert record.is_demonstration
    assert (record.event_id, record.event_basis, record.province) == (
        "ab_2024_jasper",
        "confirmed_by_content",
        "AB",
    )
    assert (record.platform, record.source_type, record.source_name) == (
        "reddit",
        "reddit_comment",
        "r/jasper",
    )
    assert record.date == date(2024, 7, 26)
    assert record.date_week == "2024-W30"
    assert record.region_evidence == {"jasper": 2, "edmonton": 1}
    assert record.keyword_groups == ["accommodation", "transportation"]
    assert record.aid_types == ["accommodation", "transportation"]
    assert not record.is_organised_effort
    assert record.mentions_animals
    assert record.urgency == "immediate"
    assert record.confidence == "medium"
    request = AidRequest.objects.get(source_record=record)
    assert request.is_demonstration
    assert request.primary_aid_type == "accommodation"
    assert request.aid_types == ["accommodation", "transportation"]
    assert request.public_location is None
    assert request.household is None
    assert request.description == "An evacuee asks for somewhere to stay."
    offer = AidOffer.objects.get()
    assert offer.is_demonstration
    assert offer.source_record.direction == "offer"
    assert offer.priority == "medium"
    assert offer.aid_request is None
    assert offer.public_location is None
    assert offer.household is None
    assert not AidRequest.objects.exclude(source_record__direction="request").exists()


def test_import_preserves_original_categories_and_projects_valid_request_categories(dataset):
    overlong = "x" * 33
    ingest(dataset({"aid_types": f"transportation||{overlong}|transportation"}))

    request = AidRequest.objects.get()
    assert request.source_record.aid_types == ["transportation", "", overlong, "transportation"]
    assert request.aid_types == ["transportation", "accommodation"]
    request.full_clean()


def test_repeat_import_preserves_rows_and_direct_offer_relationship(dataset):
    path = dataset({}, {"direction": "offer"})
    ingest(path)

    request = AidRequest.objects.get()
    offer = AidOffer.objects.get()
    offer.aid_request = request
    offer.save()
    source_ids = set(SocialMediaRecord.objects.values_list("pk", flat=True))

    ingest(path)

    assert set(SocialMediaRecord.objects.values_list("pk", flat=True)) == source_ids
    assert AidRequest.objects.get().pk == request.pk
    assert AidOffer.objects.get().pk == offer.pk
    offer.refresh_from_db()
    assert offer.aid_request == request


def test_conflicting_repeat_rolls_back_new_rows(dataset):
    ingest(dataset({}))
    revised_path = dataset(
        {"record_id": "r_0000000000000002", "direction": "offer"},
        {"record_id": "r_0000000000000001", "direction": "offer", "paraphrase_withheld": "True"},
    )

    with pytest.raises(CommandError, match="record_id r_0000000000000001"):
        ingest(revised_path)

    assert SocialMediaRecord.objects.get().direction == "request"
    assert AidRequest.objects.count() == 1
    assert not AidOffer.objects.exists()


def test_import_respects_withheld_summary_and_missing_precision(dataset):
    path = dataset({
        "date": "",
        "date_week": "",
        "region_evidence": "",
        "generalisation": "coarse_region",
        "paraphrase_withheld": "True",
        "paraphrase": "Withheld summary",
        "author_handle": "example-account",
    })
    ingest(path)

    record = SocialMediaRecord.objects.get()
    assert record.date is None
    assert record.date_week == ""
    assert record.region_evidence == {}
    assert record.generalisation == "coarse_region"
    assert record.paraphrase_withheld
    assert record.paraphrase == ""
    assert not hasattr(record, "author_handle")
    assert AidRequest.objects.get().description == ""


@pytest.mark.parametrize(
    ("field", "invalid_value"),
    [
        ("direction", "unrecognised"),
        ("urgency", "unrecognised"),
        ("date", "2024-02-30"),
        ("is_organised_effort", "perhaps"),
        ("record_id", "r_0000000000000001"),
    ],
)
def test_invalid_row_does_not_leave_partial_import(dataset, field, invalid_value):
    path = dataset({}, {field: invalid_value})
    with pytest.raises(CommandError, match=rf"row 3.*{field}"):
        ingest(path)

    assert not SocialMediaRecord.objects.exists()
    assert not AidRequest.objects.exists()
    assert not AidOffer.objects.exists()


def test_application_entries_can_persist_without_historical_provenance():
    request = AidRequest.objects.create(primary_aid_type="food_water", description="Need water.")
    direct = AidOffer.objects.create(primary_aid_type="food_water", aid_request=request)
    general = AidOffer.objects.create(primary_aid_type="food_water")

    assert list(request.offers.all()) == [direct]
    for entry in (request, direct, general):
        entry.refresh_from_db()
        assert not entry.is_demonstration
        assert entry.source_record is None
        assert entry.priority == "unclassified"
    assert general.aid_request is None


def test_demonstration_request_requires_source_provenance():
    with pytest.raises(IntegrityError), transaction.atomic():
        AidRequest.objects.create(primary_aid_type="food_water", is_demonstration=True)
