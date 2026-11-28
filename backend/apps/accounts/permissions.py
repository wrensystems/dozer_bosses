from rest_framework.permissions import BasePermission

IC_GROUP = "Incident Commander"


def is_incident_commander(user):
    return bool(
        user and user.is_authenticated and user.is_staff and user.groups.filter(name=IC_GROUP).exists()
    )


class IsIncidentCommander(BasePermission):
    """Only Incident Commanders (staff in the 'Incident Commander' group) may send notices or SMS."""

    def has_permission(self, request, view):
        return is_incident_commander(request.user)
