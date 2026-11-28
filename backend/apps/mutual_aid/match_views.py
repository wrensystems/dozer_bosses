from rest_framework import generics
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .matching import offers_for_request, requests_for_offer
from .models import AidOffer, AidRequest
from .serializers import AidOfferSerializer, AidRequestSerializer


class _MatchesView(generics.GenericAPIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request, *args, **kwargs):
        matches = self.find_matches(self.get_object())
        serializer = self.get_serializer()
        return Response([
            {"entry": serializer.to_representation(entry), "reasons": match.reasons}
            for entry, match in matches
        ])


class RequestMatchesView(_MatchesView):
    queryset = AidRequest.objects.all()
    find_matches = staticmethod(offers_for_request)
    serializer_class = AidOfferSerializer


class OfferMatchesView(_MatchesView):
    queryset = AidOffer.objects.all()
    find_matches = staticmethod(requests_for_offer)
    serializer_class = AidRequestSerializer
