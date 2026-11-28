import csv
from collections import Counter
from pathlib import Path

from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.mutual_aid.models import AidOffer, AidRequest, Priority, SocialMediaRecord

TEXT_COLUMNS = (
    "record_id",
    "coding_tier",
    "event_id",
    "event_basis",
    "province",
    "platform",
    "source_type",
    "source_name",
    "date_week",
    "origin_region",
    "destination_region",
    "engagement_bucket",
    "engagement_replies_bucket",
    "text_length_bucket",
    "generalisation",
    "direction",
    "primary_aid_type",
    "actor_type",
    "beneficiary",
    "urgency",
    "confidence",
    "paraphrase",
)
BOOLEAN_COLUMNS = ("paraphrase_withheld", "is_organised_effort", "mentions_animals")
LIST_COLUMNS = ("keyword_groups", "aid_types")
CSV_COLUMNS = {*TEXT_COLUMNS, *BOOLEAN_COLUMNS, *LIST_COLUMNS, "date", "region_evidence"}
BOOLEAN_VALUES = {"true": True, "false": False}

PRIORITIES = {
    SocialMediaRecord.Urgency.IMMEDIATE: Priority.HIGH,
    SocialMediaRecord.Urgency.SHORT_TERM: Priority.MEDIUM,
    SocialMediaRecord.Urgency.ONGOING_RECOVERY: Priority.LOW,
    SocialMediaRecord.Urgency.NOT_APPLICABLE: Priority.UNCLASSIFIED,
}
PROJECTIONS = {
    SocialMediaRecord.Direction.REQUEST: AidRequest,
    SocialMediaRecord.Direction.OFFER: AidOffer,
}


def parse_region_evidence(value):
    evidence = {}
    for item in value.split("|") if value else ():
        try:
            region, count = item.split(":")
            if not region or region in evidence or not count.isdecimal():
                raise ValueError
            evidence[region] = int(count)
        except ValueError:
            raise ValidationError(
                {"region_evidence": "Expected unique place names and counts."}
            ) from None
    return evidence


def normalize_record(row):
    values = {column: row[column] for column in TEXT_COLUMNS}
    for column in BOOLEAN_COLUMNS:
        try:
            values[column] = BOOLEAN_VALUES[row[column].lower()]
        except KeyError:
            raise ValidationError({column: "Expected True or False."}) from None
    for column in LIST_COLUMNS:
        values[column] = row[column].split("|") if row[column] else []
    values["region_evidence"] = parse_region_evidence(row["region_evidence"])
    values["date"] = row["date"] or None
    if values["paraphrase_withheld"]:
        values["paraphrase"] = ""

    record = SocialMediaRecord(**values)
    record.clean_fields()
    return {field: getattr(record, field) for field in values}


def read_records(path):
    records = {}
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream, strict=True)
        headers = reader.fieldnames or []
        missing = CSV_COLUMNS.difference(headers)
        if missing:
            raise CommandError(f"Missing CSV columns: {', '.join(sorted(missing))}.")
        if len(headers) != len(set(headers)):
            raise CommandError("The CSV header contains duplicate columns.")

        for row in reader:
            row_label = f"CSV row {reader.line_num}"
            if None in row or any(value is None for value in row.values()):
                raise CommandError(f"{row_label} has an unexpected number of columns.")
            row = {column: row[column].strip() for column in CSV_COLUMNS}
            try:
                values = normalize_record(row)
            except ValidationError as error:
                fields = ", ".join(sorted(error.message_dict))
                raise CommandError(f"{row_label} has invalid values in {fields}.") from None
            record_id = values.pop("record_id")
            if record_id in records:
                raise CommandError(f"{row_label} repeats a record_id in this file.")
            records[record_id] = values
    return records


class Command(BaseCommand):
    help = (
        "Import an anonymized Wildfire Collective CSV release as historical demonstration data. "
        "Repeating an import preserves existing records and rejects conflicting source rows."
    )

    def add_arguments(self, parser):
        parser.add_argument("dataset_path", type=Path)

    def handle(self, *args, **options):
        try:
            records = read_records(options["dataset_path"])
        except (OSError, UnicodeError, csv.Error) as error:
            raise CommandError(f"Could not read the dataset: {error}") from error

        created = Counter()
        with transaction.atomic():
            for record_id, values in records.items():
                defaults = {**values, "is_demonstration": True}
                source, source_created = SocialMediaRecord.objects.get_or_create(
                    record_id=record_id, defaults=defaults
                )
                if not source_created and any(
                    getattr(source, field) != value for field, value in defaults.items()
                ):
                    raise CommandError(
                        f"CSV data conflicts with the existing record for record_id {record_id}."
                    )
                created["source"] += source_created
                projection = PROJECTIONS.get(source.direction)
                if projection is None:
                    continue
                entry_defaults = {
                    "is_demonstration": True,
                    "description": source.paraphrase,
                    "primary_aid_type": source.primary_aid_type,
                    "priority": PRIORITIES[source.urgency],
                }
                if projection is AidRequest:
                    aid_types = list(dict.fromkeys(
                        aid_type for aid_type in source.aid_types
                        if aid_type.strip() and len(aid_type) <= 32
                    ))
                    if source.primary_aid_type not in aid_types:
                        aid_types.append(source.primary_aid_type)
                    entry_defaults["aid_types"] = aid_types
                _, entry_created = projection.objects.get_or_create(
                    source_record=source, defaults=entry_defaults
                )
                created[source.direction] += entry_created

        self.stdout.write(
            self.style.SUCCESS(
                f"Processed {len(records)} rows. Created {created['source']} social media records, "
                f"{created['request']} aid requests, and {created['offer']} aid offers."
            )
        )
