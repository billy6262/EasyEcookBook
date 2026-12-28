import hashlib
import secrets

from django.conf import settings
from django.db import models


def _hash(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


class HomeAssistantLink(models.Model):
    """A Home Assistant server that may read and change one user's meals and shopping."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="home_assistant_links"
    )
    key_hash = models.CharField(max_length=64, unique=True)
    # Called when something changes, so Home Assistant can refresh right away.
    webhook_url = models.URLField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    @classmethod
    def create_with_key(cls, user):
        """Returns the link and its key. The key itself is never stored."""
        key = secrets.token_urlsafe(32)
        return cls.objects.create(user=user, key_hash=_hash(key)), key

    @classmethod
    def for_key(cls, key: str):
        return cls.objects.select_related("user").filter(key_hash=_hash(key)).first()

    def __str__(self) -> str:
        return f"Home Assistant for {self.user}"


class Revision(models.Model):
    """A single row whose number goes up with every change."""

    number = models.PositiveBigIntegerField(default=0)

    @classmethod
    def current(cls) -> int:
        return cls.objects.filter(pk=1).values_list("number", flat=True).first() or 0

    @classmethod
    def bump(cls):
        cls.objects.get_or_create(pk=1)
        cls.objects.filter(pk=1).update(number=models.F("number") + 1)
