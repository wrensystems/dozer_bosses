from rest_framework import generics
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .matching import offer_categories, remaining_categories, offers_for_request, potential_coverage, requests_for_offer
from .models import AidOffer, AidRequest
from .serializers import AidOfferSerializer, AidRequestSerializer


class _MatchesView(generics.GenericAPIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request, *args, **kwargs):
        entry = self.get_object()
        matches = self.find_matches(entry)
        serializer = self.get_serializer()
        rows = [
            {"entry": serializer.to_representation(candidate), "reasons": match.reasons}
            for candidate, match in matches
        ]
        if isinstance(entry, AidRequest) and request.query_params.get("coverage") == "1":
            needs = remaining_categories(entry)
            for row, (offer, _) in zip(rows, matches):
                row["compatible_categories"] = sorted(needs & offer_categories(offer))
            return Response({"matches": rows, "coverage": potential_coverage(entry, matches)})
        return Response(rows)


class RequestMatchesView(_MatchesView):
    queryset = AidRequest.objects.all()
    find_matches = staticmethod(offers_for_request)
    serializer_class = AidOfferSerializer


class OfferMatchesView(_MatchesView):
    queryset = AidOffer.objects.all()
    find_matches = staticmethod(requests_for_offer)
    serializer_class = AidRequestSerializer
