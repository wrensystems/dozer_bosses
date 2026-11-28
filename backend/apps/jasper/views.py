from collections.abc import Mapping

from rest_framework.decorators import api_view, authentication_classes, parser_classes, permission_classes
from rest_framework.parsers import JSONParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.evacuation.views import household_from_request
from apps.mutual_aid.views import AidRequestDetailView

from .scenario import metadata, reset_scenario


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def scenario(request):
    return Response(metadata())


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@parser_classes([JSONParser])
def reset(request):
    if request.data != {"confirm": "jasper"}:
        return Response({"detail": "Confirm resetting the shared Jasper demonstration."}, status=400)
    reset_scenario()
    return Response(metadata())


class DemoRequestDetailView(AidRequestDetailView):
    authentication_classes = []

    def retrieve(self, request, *args, **kwargs):
        response = super().retrieve(request, *args, **kwargs)
        response.data["can_set_priority"] = True
        return response

    def may_override_priority(self, request):
        if isinstance(request.data, Mapping) and "priority" in request.data:
            household_from_request(request)
            return True
        return False
