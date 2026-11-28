from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    ActiveNoticeView,
    AdminHouseholdViewSet,
    AdminNoticeViewSet,
    HouseholdCreateView,
    MyEvacuationResponseView,
    MyHouseholdView,
)

router = DefaultRouter()
router.register("admin/households", AdminHouseholdViewSet, basename="admin-household")
router.register("admin/notices", AdminNoticeViewSet, basename="admin-notice")

urlpatterns = [
    path("households/", HouseholdCreateView.as_view()),
    path("households/me/", MyHouseholdView.as_view()),
    path("notices/active/", ActiveNoticeView.as_view()),
    path("notices/active/response/", MyEvacuationResponseView.as_view()),
    path("", include(router.urls)),
]
