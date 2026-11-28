from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
import pytest
from rest_framework.test import APIClient

from apps.accounts.permissions import IC_GROUP
from apps.evacuation.models import Household
from apps.mutual_aid.models import AidFulfillment, AidOffer, AidRequest

pytestmark = pytest.mark.django_db
URL = "/api/admin/mutual-aid/overview/"


def test_overview_requires_incident_commander_and_counts_only_outstanding_categories():
    client = APIClient()
    assert client.get(URL).status_code in (401, 403)
    user = get_user_model().objects.create_user("staff", is_staff=True)
    client.force_authenticate(user=user)
    assert client.get(URL).status_code == 403
    user.groups.add(Group.objects.create(name=IC_GROUP))
    household = Household.objects.create(contact_name="Private household name")
    fields = dict(latitude=52.9, longitude=-118.1, community="Private location text")
    row = AidRequest.objects.create(primary_aid_type="water", aid_types=["water", "food"],
                                    priority="high", description="Secret residence", **fields)
    offer = AidOffer.objects.create(household=household, primary_aid_type="food", capacity=3, **fields)
    AidOffer.objects.create(household=household, primary_aid_type="water", capacity=None, **fields)
    AidFulfillment.objects.create(request=row, offer=offer, category="food")
    AidRequest.objects.create(primary_aid_type="medical", latitude=53.4, longitude=-117.6)
    data = client.get(URL, {"community": "Jasper"}).json()
    assert data["priority_distribution"]["high"] == 1
    assert data["outstanding_requests"] == [{"id": row.id, "priority": "high", "community": "Jasper",
                                             "remaining_categories": ["water"]}]
    assert (data["confirmed_categories"], data["partially_fulfilled_requests"]) == (1, 1)
    assert (data["available_providers"], data["remaining_capacity"], data["offers_without_capacity"]) == (1, 3, 1)
    assert all(s not in str(data) for s in ["Secret residence", "Private household name", "Private location text", "-118.1"])
    food = client.get(URL, {"category": "food"}).json()
    assert food["confirmed_categories"] == 1
    assert food["outstanding_requests"] == []
