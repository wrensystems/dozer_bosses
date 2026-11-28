import random

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.management.base import BaseCommand

from config.scenario_db import in_jasper, jasper_database
from apps.accounts.permissions import IC_GROUP
from apps.jasper import COMMANDER_USERNAME
from apps.evacuation.models import Household, HouseholdMember

# Public demo credentials; never seed these in production.
COMMANDER_PASSWORD = "jasper-exercise"
MOCK_EMAIL_DOMAIN = "mock.invalid"  # marks seeded rows so re-running replaces only them

TOWN_CENTRE = (52.8737, -118.0814)
FIRST = ["Alder", "Birch", "Cedar", "Dune", "Ember", "Fern", "Glen", "Heron", "Iris", "Juniper", "Kestrel", "Larch", "Maple", "Nettle", "Otter", "Pine", "Quill", "Rowan", "Sorrel", "Thistle"]
LAST = ["Mockington", "Demoson", "Testfield", "Samplewood", "Fakeman", "Placeholder", "Notreal", "Pretend"]
STREETS = ["Connaught Drive", "Patricia Street", "Geikie Street", "Hazel Avenue", "Miette Avenue", "Bonhomie Street", "Colin Crescent", "Cabin Creek Drive", "Turret Crescent", "Princess Street"]

# (count, lat offset range, lng offset range, area): townsite plus outlying homes, some outside the likely burn area
CLUSTERS = [
    (38, (-0.0055, 0.0075), (-0.0140, 0.0130), "Jasper"),
    (6, (0.030, 0.045), (0.000, 0.015), "Pyramid Lake Road, Jasper National Park"),
    (4, (-0.050, -0.030), (0.010, 0.030), "Highway 93 South, Jasper National Park"),
    (4, (0.015, 0.030), (0.080, 0.110), "Highway 16 East, Jasper National Park"),
]


def commander():
    if not in_jasper():
        raise RuntimeError("Exercise credentials require the Jasper database.")
    user, created = get_user_model().objects.get_or_create(
        username=COMMANDER_USERNAME, defaults={"email": "commander@example.com", "is_staff": True}
    )
    user.is_staff = True
    if created:
        user.set_password(COMMANDER_PASSWORD)
    user.save()
    user.groups.add(Group.objects.get_or_create(name=IC_GROUP)[0])
    return user


def seed_households(allow_live=False):
    if not in_jasper() and not allow_live:
        raise RuntimeError("Exercise households require the Jasper database.")
    rng = random.Random(2024_07_22)
    n = 0
    for count, (lat_lo, lat_hi), (lng_lo, lng_hi), area in CLUSTERS:
        for _ in range(count):
            n += 1
            first, last = FIRST[n % len(FIRST)], LAST[n % len(LAST)]
            street = rng.choice(STREETS) if area == "Jasper" else area
            address = f"{100 + n} {street}" if area == "Jasper" else f"{n} {street}"
            if allow_live and Household._base_manager.filter(email=f"mock{n:02d}@{MOCK_EMAIL_DOMAIN}", retired_fixture=False).exists():
                continue
            h = Household.objects.create(
                contact_name=f"{first} {last} (MOCK)",
                phone=f"780-555-{n:04d}",
                email=f"mock{n:02d}@{MOCK_EMAIL_DOMAIN}",
                street_address=address, city="Jasper", state="AB", postal_code="T0E 1E0",
                latitude=round(TOWN_CENTRE[0] + rng.uniform(lat_lo, lat_hi), 6),
                longitude=round(TOWN_CENTRE[1] + rng.uniform(lng_lo, lng_hi), 6),
                survey_completed=True,
            )
            HouseholdMember.objects.create(household=h, name=f"{first} {last} (MOCK)", age=20 + n % 50, relationship="Self")


class Command(BaseCommand):
    help = "Initialize the isolated Jasper exercise and its fictional households."

    def handle(self, *args, **options):
        from apps.jasper.scenario import ensure_scenario

        with jasper_database():
            ensure_scenario()
        self.stdout.write(self.style.SUCCESS("Jasper exercise initialized."))
