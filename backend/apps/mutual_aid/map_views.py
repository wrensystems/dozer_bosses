from django.db.models import Q
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework.permissions import AllowAny
from rest_framework.renderers import JSONRenderer
from rest_framework.response import Response
from rest_framework.views import APIView

from config.scenario_db import in_jasper

from .matching import remaining_categories
from .classification import classify_request
from .models import AidOffer, AidRequest
from .serializers import public_map_provider_name


class GeoJSONRenderer(JSONRenderer):
    media_type = "application/geo+json"
    format = "geojson"


def _map_feature(entry, kind, *, provider_type, provider_name="", availability=None,
                 priority_source=None, inferred_categories=(), remaining=None):
    location = entry.public_location
    contact = {}
    if in_jasper():
        # Fictional exercise contact; 555-01xx numbers are reserved for fiction.
        number = (entry.replay_number or entry.pk) % 50 + (0 if kind == "request" else 50)
        contact = {
            "contact_name": provider_name or f"Simulated {kind} contact {entry.replay_number or entry.pk}",
            "contact_phone": f"780-555-01{number:02d}",
        }
    return {
        "type": "Feature",
        "id": f"{kind}-{entry.pk}",
        "geometry": {"type": "Point", "coordinates": [location["longitude"], location["latitude"]]},
        "properties": {
            **({"community": location["community"]} if "community" in location else {}),
            "kind": kind,
            "id": entry.pk,
            "provider_type": provider_type,
            "provider_name": provider_name,
            "aid_types": remaining if remaining is not None else list(dict.fromkeys((entry.primary_aid_type, *entry.aid_types, *inferred_categories))),
            "priority": entry.priority,
            "priority_source": priority_source,
            "availability": availability,
            **contact,
        },
    }


@method_decorator(never_cache, name="dispatch")
class MutualAidMapView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    renderer_classes = [GeoJSONRenderer, JSONRenderer]

    def get(self, request):
        located_current = {"is_demonstration": False, "latitude__isnull": False, "longitude__isnull": False}
        requests = AidRequest.objects.filter(resolved_at__isnull=True, **located_current).prefetch_related("fulfillments").order_by("pk")
        offers = AidOffer.objects.filter(
            Q(capacity__isnull=True) | Q(capacity__gt=0),
            **located_current,
            aid_request__isnull=True,
            availability__in=(AidOffer.Availability.AVAILABLE_NOW, AidOffer.Availability.BY_ARRANGEMENT),
        ).select_related("household").order_by("pk")

        features = []
        for entry in requests:
            classification = classify_request(entry.description, entry.aid_types or [entry.primary_aid_type])
            remaining = sorted(remaining_categories(entry)) if entry.fulfillments.all() else None
            if remaining == []:
                continue
            features.append(_map_feature(
                entry, "request", remaining=remaining, provider_type=AidOffer.ProviderType.INDIVIDUAL,
                priority_source=entry.priority_source, inferred_categories=classification["inferred_aid_types"],
            ))
        for entry in offers:
            features.append(_map_feature(
                entry, "offer", provider_type=entry.provider_type,
                provider_name=public_map_provider_name(entry), availability=entry.availability,
            ))
        return Response({"type": "FeatureCollection", "features": features})
