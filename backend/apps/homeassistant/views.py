import ipaddress
from urllib.parse import urlsplit

from django.db import transaction
from rest_framework import serializers
from rest_framework.generics import get_object_or_404
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from apps.planner.models import PlannedMeal, ShoppingItem
from apps.planner.services import (
    clear_items,
    copy_meal,
    finish_shopped_meals,
    mark_cooked,
    move_meal,
    on_shopping_list,
)

from .authentication import LinkAuthentication
from .models import Revision
from .state import state_for


class LinkView(APIView):
    """Reached only with a Home Assistant key, never with a browser sign-in."""

    authentication_classes = [LinkAuthentication]
    permission_classes = [IsAuthenticated]
    throttle_classes = [AnonRateThrottle]

    def validated(self, serializer_class):
        serializer = serializer_class(data=self.request.data)
        serializer.is_valid(raise_exception=True)
        return serializer.validated_data


class ItemsSerializer(serializers.Serializer):
    ids = serializers.ListField(child=serializers.IntegerField(), allow_empty=False)


class CheckSerializer(ItemsSerializer):
    checked = serializers.BooleanField()


class StatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=PlannedMeal.STATUS_CHOICES)


class DateSerializer(serializers.Serializer):
    date = serializers.DateField(allow_null=True, default=None)


class WebhookSerializer(serializers.Serializer):
    url = serializers.URLField(allow_blank=True)

    def validate_url(self, url):
        if url:
            try:
                private = ipaddress.ip_address(urlsplit(url).hostname or "").is_private
            except ValueError:
                private = False
            if not private:
                raise serializers.ValidationError("Use an address on the home network.")
        return url


class StateView(LinkView):
    def get(self, request):
        return Response(state_for(request.user))


class CheckItemsView(LinkView):
    def post(self, request):
        data = self.validated(CheckSerializer)
        on_shopping_list(
            ShoppingItem.objects.filter(user=request.user, pk__in=data["ids"])
        ).update(is_checked=data["checked"])
        return Response(state_for(request.user))


class RemoveItemsView(LinkView):
    """Ticked items are cleared as bought. Unticked ones are deleted, as they aren't needed."""

    @transaction.atomic
    def post(self, request):
        items = on_shopping_list(
            ShoppingItem.objects.filter(
                user=request.user, pk__in=self.validated(ItemsSerializer)["ids"]
            )
        )
        items.filter(is_checked=False).delete()
        clear_items(request.user, items.filter(is_checked=True))
        finish_shopped_meals(request.user)
        return Response(state_for(request.user))


class MealStatusView(LinkView):
    def post(self, request, pk):
        status = self.validated(StatusSerializer)["status"]
        meal = get_object_or_404(
            PlannedMeal.objects.exclude(status=PlannedMeal.STATUS_COOKED),
            pk=pk,
            created_by=request.user,
            is_template=False,
        )
        if status == PlannedMeal.STATUS_COOKED:
            mark_cooked(meal, request.user)
        else:
            move_meal(meal, status)
        return Response(state_for(request.user))


class MealDateView(LinkView):
    def post(self, request, pk):
        meal = get_object_or_404(
            PlannedMeal, pk=pk, created_by=request.user, is_template=False
        )
        meal.planned_date = self.validated(DateSerializer)["date"]
        meal.save(update_fields=["planned_date", "updated_at"])
        return Response(state_for(request.user))


class PlanTemplateView(LinkView):
    def post(self, request, pk):
        template = get_object_or_404(
            PlannedMeal, pk=pk, created_by=request.user, is_template=True
        )
        copy_meal(
            template,
            user=request.user,
            planned_date=self.validated(DateSerializer)["date"],
            source_template=template,
        )
        return Response(state_for(request.user))


class WebhookView(LinkView):
    """Home Assistant registers where to call when something changes."""

    def post(self, request):
        request.auth.webhook_url = self.validated(WebhookSerializer)["url"]
        request.auth.save(update_fields=["webhook_url"])
        return Response(status=204)


class RevisionView(APIView):
    """Open pages poll this small endpoint and reload their data when it goes up."""

    permission_classes = [IsAuthenticated]
    throttle_classes = []

    def get(self, request):
        return Response({"revision": Revision.current()})
