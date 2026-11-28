from django.urls import path

from .lifecycle import FulfillRequestView, ResolveRequestView
from .overview import MutualAidOverviewView
from .map_views import MutualAidMapView
from .match_views import OfferMatchesView, RequestMatchesView
from .views import AidOfferDetailView, AidOfferListView, AidRequestDetailView, AidRequestListView, OfferInterestView

app_name = "mutual_aid"

urlpatterns = [
    path("admin/mutual-aid/overview/", MutualAidOverviewView.as_view(), name="commander-overview"),
    path("mutual-aid/map/", MutualAidMapView.as_view(), name="map"),
    path("requests/<int:pk>/matches/", RequestMatchesView.as_view(), name="request-matches"),
    path("offers/<int:pk>/matches/", OfferMatchesView.as_view(), name="offer-matches"),
    path("requests/<int:pk>/fulfill/", FulfillRequestView.as_view(), name="request-fulfill"),
    path("requests/<int:pk>/resolve/", ResolveRequestView.as_view(), name="request-resolve"),
    path("requests/", AidRequestListView.as_view(), name="request-list"),
    path("requests/<int:pk>/", AidRequestDetailView.as_view(), name="request-detail"),
    path("offers/", AidOfferListView.as_view(), name="offer-list"),
    path("offers/<int:pk>/", AidOfferDetailView.as_view(), name="offer-detail"),
    path("requests/<int:pk>/offers/<int:offer_id>/interest/", OfferInterestView.as_view(), name="offer-interest"),
]
