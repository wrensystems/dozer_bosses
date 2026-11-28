import uuid

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


def fill_tokens(apps, schema_editor):
    Household = apps.get_model("evacuation", "Household")
    alias = schema_editor.connection.alias
    for h in Household.objects.using(alias).all():
        h.access_token = uuid.uuid4()
        h.save(using=alias, update_fields=["access_token"])


class Migration(migrations.Migration):
    dependencies = [
        ("evacuation", "0001_initial"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name="household",
            name="access_token",
            field=models.UUIDField(null=True, editable=False),
        ),
        migrations.RunPython(fill_tokens, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="household",
            name="access_token",
            field=models.UUIDField(default=uuid.uuid4, editable=False, unique=True),
        ),
        migrations.AlterField(
            model_name="household",
            name="owner",
            field=models.OneToOneField(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.CASCADE,
                related_name="household",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
    ]
