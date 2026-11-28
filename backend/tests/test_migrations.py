from django.core.management import call_command


import pytest


@pytest.mark.django_db(databases=["default", "jasper"])
def test_model_changes_have_committed_migrations():
    # The container only runs `migrate`; models without a migration break existing databases.
    call_command("makemigrations", "--check", "--dry-run")
