from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import AdminHouseholdViewSet, HouseholdCreateView, MyHouseholdView

router = DefaultRouter()
router.register("admin/households", AdminHouseholdViewSet, basename="admin-household")

urlpatterns = [
    path("households/", HouseholdCreateView.as_view()),
    path("households/me/", MyHouseholdView.as_view()),
    path("", include(router.urls)),
]
