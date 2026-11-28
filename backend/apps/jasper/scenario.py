from datetime import datetime, timezone
from functools import wraps

from django.db import transaction

from apps.evacuation.models import EvacuationNotice, Household
from apps.evacuation.serializers import PublicNoticeSerializer
from apps.mutual_aid.jasper_demo import jasper_source_metadata, seed_jasper_mutual_aid
from apps.mutual_aid.models import AidOffer, AidRequest
from config.scenario_db import JASPER_DB, in_jasper, jasper_database


def seed_scenario():
    if not in_jasper():
        raise RuntimeError("The Jasper scenario requires the isolated demo database.")
    seed_jasper_mutual_aid()
    notice = EvacuationNotice.objects.create(
        title="Simulated Jasper evacuation notice",
        reason="Wildfire evacuation exercise based on the July 2024 Jasper incident.",
        message="Use the Jasper board and map to coordinate assistance for fictional households.",
    )
    EvacuationNotice.objects.filter(pk=notice.pk).update(created_at=datetime(2024, 7, 24, 17, tzinfo=timezone.utc))


def reset_scenario():
    if not in_jasper():
        raise RuntimeError("Reset requires the isolated demo database.")
    AidOffer.objects.all().delete()
    AidRequest.objects.all().delete()
    Household.objects.all().delete()
    EvacuationNotice.objects.all().delete()
    seed_scenario()


def metadata():
    notice = EvacuationNotice.objects.get(is_active=True)
    return {
        "slug": "jasper",
        "title": "Jasper 2024 demonstration",
        "mode": "demonstration",
        "generation": notice.pk,
        "incident": {
            "title": "Jasper wildfire evacuation exercise",
            "status": "Simulated evacuation in progress",
            "simulated": True,
        },
        "notice": PublicNoticeSerializer(notice).data,
        "counts": {"requests": AidRequest.objects.count(), "offers": AidOffer.objects.count()},
        "historical_mutual_aid": jasper_source_metadata(),
    }


def scenario_view(view):
    @wraps(view)
    def scoped(request, *args, **kwargs):
        # No staff or session identity is needed by a demonstration participant.
        request.META.pop("HTTP_AUTHORIZATION", None)
        with jasper_database():
            initialize_or_write = request.method not in ("GET", "HEAD", "OPTIONS") or not AidRequest.objects.filter(replay_number=1).exists()
            with transaction.atomic(using=JASPER_DB):
                if initialize_or_write:
                    # Take SQLite's database-wide write reservation first. A reset, first visit
                    # or concurrent participant edit must finish before we read a baseline.
                    EvacuationNotice.objects.filter(pk=-1).update(is_active=False)
                    if not EvacuationNotice.objects.exists():
                        seed_scenario()
                    elif not AidRequest.objects.filter(replay_number=1).exists():
                        seed_jasper_mutual_aid(upgrade=True)
                response = view(request, *args, **kwargs)
                if hasattr(response, "render"):
                    response.render()
                if response.status_code >= 400:
                    transaction.set_rollback(True, using=JASPER_DB)
                response["Cache-Control"] = "no-store"
                return response
    return scoped
