from . import notify

WATCHED = ("/api/planner/", "/api/recipes/", "/api/scraper/", "/api/ha/", "/admin/")
IGNORED = ("/api/ha/webhook/", "/admin/login/", "/admin/logout/")


class ChangeNotifyMiddleware:
    """Announces a change after any request that saved something."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if (
            request.method not in ("GET", "HEAD", "OPTIONS")
            and response.status_code < 400
            and request.path.startswith(WATCHED)
            and not request.path.startswith(IGNORED)
        ):
            notify.changed()
        return response
