from django.urls import path
from rest_framework.decorators import api_view, authentication_classes, permission_classes, renderer_classes
from rest_framework.permissions import AllowAny
from rest_framework.renderers import JSONRenderer
from rest_framework.response import Response

from .feeds import SOURCE, snapshot


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
@renderer_classes([JSONRenderer])
def feed(request, name):
    data = snapshot(name)
    return Response(data, status=503 if data["state"] == "unavailable" else 200,
                    headers={"Cache-Control": "no-store"})


urlpatterns = [path(f"feeds/{name}/", feed, {"name": name}, name=f"map-feed-{name}") for name in SOURCE]
