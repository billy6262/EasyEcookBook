from rest_framework.authentication import BaseAuthentication, get_authorization_header
from rest_framework.exceptions import AuthenticationFailed

from .models import HomeAssistantLink


class LinkAuthentication(BaseAuthentication):
    """`Authorization: Bearer <key>`. Used only by the Home Assistant endpoints."""

    def authenticate(self, request):
        parts = get_authorization_header(request).decode("latin-1").split()
        if len(parts) != 2 or parts[0].lower() != "bearer":
            return None
        link = HomeAssistantLink.for_key(parts[1])
        if link is None or not link.user.is_active:
            raise AuthenticationFailed("Unknown Home Assistant key.")
        return link.user, link

    def authenticate_header(self, request):
        return "Bearer"
