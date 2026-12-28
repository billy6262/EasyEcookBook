from django.conf import settings
from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Fail when production settings contain unsafe defaults."

    def handle(self, *args, **options):
        errors = []
        if settings.DEBUG:
            errors.append("DEBUG must be False.")
        if not settings.SECURE_SSL_REDIRECT:
            errors.append("SECURE_SSL_REDIRECT must be enabled.")
        if not settings.SESSION_COOKIE_SECURE or not settings.CSRF_COOKIE_SECURE:
            errors.append("Session and CSRF cookies must require HTTPS.")
        if not settings.SECURE_PROXY_SSL_HEADER:
            errors.append("SECURE_PROXY_SSL_HEADER must be configured behind the TLS proxy.")

        local_hosts = {"localhost", "127.0.0.1", "[::1]"}
        if not settings.ALLOWED_HOSTS or any(host.casefold() in local_hosts for host in settings.ALLOWED_HOSTS):
            errors.append("ALLOWED_HOSTS must contain only production hostnames.")

        origins = [*settings.CORS_ALLOWED_ORIGINS, *settings.CSRF_TRUSTED_ORIGINS]
        if not origins or any(not origin.startswith("https://") for origin in origins):
            errors.append("CORS and CSRF trusted origins must use HTTPS.")
        if not settings.MINIO_PUBLIC_URL_BASE.startswith("https://"):
            errors.append("The public media URL must use HTTPS.")
        if any(marker in settings.SECRET_KEY.casefold() for marker in ("change-me", "dev-insecure")):
            errors.append("SECRET_KEY contains a placeholder value.")

        if errors:
            raise CommandError("\n".join(errors))
        self.stdout.write(self.style.SUCCESS("Production security configuration is valid."))