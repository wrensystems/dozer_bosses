from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    ActiveNoticeView, PublishedNoticeView,
    AdminCheckInViewSet,
    AdminHouseholdViewSet,
    AdminNoticeViewSet,
    HouseholdCreateView,
    MyCheckInView,
    MyEvacuationResponseView,
    MyHouseholdView,
    MyLocationView,
)

from .ic_views import IncidentMapHouseholdsView, SendToAreaView, SmsConfigView, SmsLogView

router = DefaultRouter()
router.register("admin/households", AdminHouseholdViewSet, basename="admin-household")
router.register("admin/checkins", AdminCheckInViewSet, basename="admin-checkin")
router.register("admin/notices", AdminNoticeViewSet, basename="admin-notice")

resident_patterns = [
    path("households/", HouseholdCreateView.as_view()),
    path("households/me/", MyHouseholdView.as_view()),
    path("notices/public/", PublishedNoticeView.as_view()),
    path("notices/active/", ActiveNoticeView.as_view()),
    path("households/me/checkin/", MyCheckInView.as_view()),
    path("households/me/location/", MyLocationView.as_view()),
    path("notices/active/response/", MyEvacuationResponseView.as_view()),
    path("admin/map/households/", IncidentMapHouseholdsView.as_view()),
    path("admin/send-to-area/", SendToAreaView.as_view()),
    path("admin/sms/config/", SmsConfigView.as_view()),
    path("admin/sms/", SmsLogView.as_view()),
]

urlpatterns = [
    *resident_patterns,
    path("", include(router.urls)),
]
