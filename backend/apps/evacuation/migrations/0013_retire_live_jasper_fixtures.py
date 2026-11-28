from django.contrib.auth.hashers import check_password
from django.db import migrations, models


def retire_stock_demo(apps, schema_editor):
    alias = schema_editor.connection.alias
    if alias != "default":
        return
    # Exact identifying fields from the former opt-in seed command. Preserve records
    # and relations for historical notice delivery; exclude them from operations.
    homes = apps.get_model("evacuation", "Household").objects.using(alias)
    for number in range(1, 53):
        homes.filter(email=f"mock{number:02d}@mock.invalid", phone=f"780-555-{number:04d}",
                     contact_name__endswith=" (MOCK)", city="Jasper", postal_code="T0E 1E0").update(retired_fixture=True)
    users = apps.get_model("auth", "User").objects.using(alias)
    account = users.filter(username="commander", email="commander@example.com", is_staff=True).first()
    if account and check_password("commander12345", account.password):
        users.filter(pk=account.pk).update(is_active=False)



class Migration(migrations.Migration):

    dependencies = [
        ('evacuation', '0012_incident_commander_notices'),
    ]

    operations = [
        migrations.AddField(
            model_name='household',
            name='retired_fixture',
            field=models.BooleanField(default=False, editable=False),
        ),
        migrations.RunPython(retire_stock_demo, migrations.RunPython.noop),
    ]
