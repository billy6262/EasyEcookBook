from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

from apps.homeassistant.models import HomeAssistantLink


class Command(BaseCommand):
    help = "Create a key that lets Home Assistant use one user's meals and shopping list."

    def add_arguments(self, parser):
        parser.add_argument("email")

    def handle(self, *args, email, **options):
        user = get_user_model().objects.filter(email__iexact=email, is_active=True).first()
        if user is None:
            raise CommandError("No active user has that email address.")
        _, key = HomeAssistantLink.create_with_key(user)
        self.stdout.write(key)
