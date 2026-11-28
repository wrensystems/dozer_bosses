from django.core.management.base import BaseCommand

from apps.evacuation.management.commands.seed_jasper import seed_households
from apps.evacuation.models import Household


class Command(BaseCommand):
    help = "Add ~52 clearly fake Jasper households (with coordinates) to the LIVE database so the IC map at /admin/send-notice has homes. Safe to re-run."

    def handle(self, *args, **options):
        seed_households(allow_live=True)
        total = Household.objects.exclude(latitude=None).count()
        self.stdout.write(self.style.SUCCESS(f"Live database now has {total} geocoded homes."))
