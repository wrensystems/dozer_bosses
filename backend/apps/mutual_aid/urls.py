from django.urls import path

from .views import AidOfferListView, AidRequestDetailView, AidRequestListView

app_name = "mutual_aid"

urlpatterns = [
    path("requests/", AidRequestListView.as_view(), name="request-list"),
    path("requests/<int:pk>/", AidRequestDetailView.as_view(), name="request-detail"),
    path("offers/", AidOfferListView.as_view(), name="offer-list"),
]
