from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.management.base import BaseCommand, CommandError

from apps.accounts.permissions import IC_GROUP


class Command(BaseCommand):
    help = "Create or update a live (non-exercise) Incident Commander account; reactivates it if retired."

    def add_arguments(self, parser):
        parser.add_argument("--username", required=True)
        parser.add_argument("--password", required=True)

    def handle(self, *args, username, password, **options):
        if not username.strip() or not password:
            raise CommandError("Username and password are required.")
        user, _ = get_user_model().objects.get_or_create(username=username, defaults={"email": f"{username}@example.com"})
        user.is_staff = True
        user.is_active = True
        user.set_password(password)
        user.save()
        user.groups.add(Group.objects.get_or_create(name=IC_GROUP)[0])
        self.stdout.write(f"Incident Commander '{username}' is ready.")
