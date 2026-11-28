from django.core.management.base import BaseCommand
from django.utils import timezone

from apps.evacuation.models import EvacuationNotice
from config.scenario_db import JASPER_DB


class Command(BaseCommand):
    help = "End every active evacuation notice in the live database and the Jasper exercise database (no login needed)."

    def handle(self, *args, **options):
        for alias in ("default", JASPER_DB):
            ended = EvacuationNotice.objects.using(alias).filter(is_active=True).update(is_active=False, ended_at=timezone.now())
            self.stdout.write(f"{alias}: ended {ended} active notice(s)")
