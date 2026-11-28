from django.db import migrations
from django.db.models import Case, When, Value, BooleanField, F


def invert(apps, schema_editor):
    for name in ("EvacuationResponse", "DeviceCheckIn"):
        model = apps.get_model("evacuation", name)
        model.objects.using(schema_editor.connection.alias).update(needs_emergency_services=Case(
            When(needs_emergency_services=True, then=Value(False)), default=Value(True), output_field=BooleanField()))


class Migration(migrations.Migration):

    dependencies = [
        ("evacuation", "0006_device_checkin"),
    ]

    operations = [
        migrations.RenameField("evacuationresponse", "is_safe", "needs_emergency_services"),
        migrations.RenameField("devicecheckin", "is_safe", "needs_emergency_services"),
        # Old is_safe=True means no emergency services needed, so flip the stored values.
        migrations.RunPython(invert, invert),
    ]
