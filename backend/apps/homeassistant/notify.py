"""Tells Home Assistant and open browser pages that something changed."""

import logging
import threading
import urllib.request

from .models import HomeAssistantLink, Revision

logger = logging.getLogger(__name__)


def _call(url: str):
    try:
        request = urllib.request.Request(url, data=b"", method="POST")
        urllib.request.urlopen(request, timeout=3).close()
    except Exception as error:
        # Home Assistant also syncs on a schedule, so a missed call is not lost.
        logger.warning("Could not reach Home Assistant: %s", type(error).__name__)


def changed():
    Revision.bump()
    for url in HomeAssistantLink.objects.exclude(webhook_url="").values_list(
        "webhook_url", flat=True
    ):
        threading.Thread(target=_call, args=(url,), daemon=True).start()
