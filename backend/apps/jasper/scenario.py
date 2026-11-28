from datetime import datetime, timezone
from functools import wraps

from django.contrib.auth import get_user_model
from django.db import transaction

from apps.evacuation.management.commands.seed_jasper import commander, seed_households
from apps.jasper import COMMANDER_USERNAME
from apps.evacuation.models import EvacuationNotice, Household, SmsMessage
from apps.evacuation.serializers import PublicNoticeSerializer
from apps.mutual_aid.jasper_demo import jasper_source_metadata, seed_jasper_mutual_aid
from apps.mutual_aid.models import AidOffer, AidRequest
from config.scenario_db import JASPER_DB, in_jasper, jasper_database


def seed_scenario():
    if not in_jasper():
        raise RuntimeError("The Jasper scenario requires the isolated demo database.")
    seed_jasper_mutual_aid()
    commander()
    seed_households()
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
    SmsMessage.objects.all().delete()
    Household.objects.all().delete()
    get_user_model().objects.all().delete()
    EvacuationNotice.objects.all().delete()
    seed_scenario()


def metadata():
    notice = EvacuationNotice.objects.filter(is_active=True).first()
    return {
        "slug": "jasper",
        "title": "Jasper 2024 demonstration",
        "mode": "demonstration",
        "generation": EvacuationNotice.objects.order_by("pk").values_list("pk", flat=True).first(),
        "incident": {
            "title": "Jasper wildfire evacuation exercise",
            "status": "Simulated evacuation in progress" if notice else "No active evacuation notice",
            "simulated": True,
        },
        "notice": PublicNoticeSerializer(notice).data if notice else None,
        "counts": {"requests": AidRequest.objects.count(), "offers": AidOffer.objects.count()},
        "historical_mutual_aid": jasper_source_metadata(),
    }


def ensure_scenario(*, writing=False):
    if not in_jasper():
        raise RuntimeError("Initialization requires the Jasper database.")
    user = get_user_model()
    if not writing and AidRequest.objects.filter(replay_number=1).exists() and user.objects.filter(username=COMMANDER_USERNAME).exists():
        return
    with transaction.atomic(using=JASPER_DB):
        # Reserve the SQLite writer before reading any initialization state.
        EvacuationNotice.objects.filter(pk=-1).update(is_active=False)
        if not EvacuationNotice.objects.exists():
            seed_scenario()
        else:
            if not AidRequest.objects.filter(replay_number=1).exists():
                seed_jasper_mutual_aid(upgrade=True)
            if not user.objects.filter(username=COMMANDER_USERNAME).exists():
                commander()
                seed_households()


def scenario_view(view):
    @wraps(view)
    def scoped(request, *args, **kwargs):
        with jasper_database():
            writing = request.method not in ("GET", "HEAD", "OPTIONS")
            if not writing:
                ensure_scenario()
            with transaction.atomic(using=JASPER_DB):
                if writing:
                    ensure_scenario(writing=True)
                response = view(request, *args, **kwargs)
                if hasattr(response, "render"):
                    response.render()
                if response.status_code >= 400:
                    transaction.set_rollback(True, using=JASPER_DB)
                response["Cache-Control"] = "no-store"
                return response
    return scoped
