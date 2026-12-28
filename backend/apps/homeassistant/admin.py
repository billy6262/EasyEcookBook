from django.contrib import admin

from .models import HomeAssistantLink


@admin.register(HomeAssistantLink)
class HomeAssistantLinkAdmin(admin.ModelAdmin):
    """Delete a link to revoke its key. Create one with `manage.py create_ha_key`."""

    list_display = ["user", "created_at"]
    fields = ["user", "created_at"]
    readonly_fields = ["user", "created_at"]

    def has_add_permission(self, request):
        return False
