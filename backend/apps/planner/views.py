from django.db import models as dj_models, transaction
from django.utils import timezone
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.core.demo import effective_user
from apps.planner.ingredients import (
    add_extra_item,
    add_recipe_items,
    rebuild_items,
    rescale_recipe_items,
)
from apps.planner.models import (
    CookingLog,
    PlannedMeal,
    PlannedMealIngredient,
    PlannedMealRecipe,
    ShoppingItem,
)
from apps.planner.serializers import (
    CookingLogSerializer,
    PlannedMealDetailSerializer,
    PlannedMealIngredientSerializer,
    PlannedMealListSerializer,
    ShoppingItemSerializer,
)
from apps.recipes.models import Recipe


def _reject_template(meal):
    """Templates can only be copied; shopping and cooking happen on the copy."""
    if meal is not None and meal.is_template:
        raise ValidationError(
            {"detail": "Templates can't be shopped or cooked. Add a copy to Planned first."}
        )


def _copy_meal(source, *, user, **fields):
    """Copy a meal's contents into a new meal with its own fresh life cycle."""
    with transaction.atomic():
        copy = PlannedMeal.objects.create(
            name=source.name,
            notes=source.notes,
            instructions=source.instructions,
            created_by=user,
            **fields,
        )
        PlannedMealRecipe.objects.bulk_create(
            PlannedMealRecipe(
                planned_meal=copy,
                recipe_id=mr.recipe_id,
                display_order=mr.display_order,
                target_servings=mr.target_servings,
            )
            for mr in source.meal_recipes.all()
        )
        PlannedMealIngredient.objects.bulk_create(
            PlannedMealIngredient(
                planned_meal=copy, name=i.name, quantity=i.quantity, unit=i.unit
            )
            for i in source.extra_ingredients.all()
        )
        if not copy.is_template:
            rebuild_items(copy)
    return copy


def _selected_meals(request, *statuses):
    """The user's own meals in {ids: [...]} that have one of the given statuses."""
    ids = request.data.get("ids")
    if not isinstance(ids, list) or not all(isinstance(i, int) for i in ids):
        raise ValidationError({"detail": "ids must be a list of meal IDs."})
    return list(
        PlannedMeal.objects.filter(
            created_by=request.user, id__in=ids, is_template=False, status__in=statuses
        )
    )


def _mark_cooked(meal, user, notes=""):
    with transaction.atomic():
        meal.status = PlannedMeal.STATUS_COOKED
        meal.save(update_fields=["status", "updated_at"])
        CookingLog.objects.create(user=user, planned_meal=meal, notes=notes)


def _undo_cooked(meal):
    """Put a cooked meal back in Ready to Cook, as if it had not been cooked."""
    with transaction.atomic():
        meal.status = PlannedMeal.STATUS_SHOPPED
        meal.save(update_fields=["status", "updated_at"])
        log = meal.cooking_logs.order_by("-cooked_at").first()
        # A log with notes is something the user wrote, so it stays.
        if log and not log.notes:
            log.delete()


def _finish_shopped_meals(user):
    """
    Move meals to Ready to Cook once every ingredient has been ticked off and
    cleared from the shopping list. Returns the meals that moved.
    """
    outstanding = ShoppingItem.objects.filter(planned_meal=dj_models.OuterRef("pk")).exclude(
        is_checked=True, is_cleared=True
    )
    finished = list(
        PlannedMeal.objects.filter(
            dj_models.Exists(ShoppingItem.objects.filter(planned_meal=dj_models.OuterRef("pk"))),
            ~dj_models.Exists(outstanding),
            created_by=user,
            is_template=False,
            status=PlannedMeal.STATUS_SHOPPING,
        )
    )
    for meal in finished:
        meal.status = PlannedMeal.STATUS_SHOPPED
        meal.shopped_at = timezone.now()
        meal.save(update_fields=["status", "shopped_at", "updated_at"])
    return finished


def _move_meal(meal, new_status):
    """Move a meal to planned, shopping or shopped, and its items with it."""
    old_status = meal.status
    if new_status == old_status:
        return
    items = ShoppingItem.objects.filter(planned_meal=meal)

    with transaction.atomic():
        meal.status = new_status
        if new_status == PlannedMeal.STATUS_SHOPPED:
            meal.shopped_at = timezone.now()
            # Items that never reached the shopping list don't need to appear on it.
            skipped = old_status == PlannedMeal.STATUS_PLANNED
            items.update(is_checked=True)
            if skipped:
                items.update(is_cleared=True)
            else:
                # The shopper likely picked up the same ingredients for other meals.
                ShoppingItem.objects.filter(
                    user_id=meal.created_by_id,
                    planned_meal__status=PlannedMeal.STATUS_SHOPPING,
                    ingredient_name__in=list(items.values_list("ingredient_name", flat=True)),
                ).exclude(planned_meal=meal).update(is_checked=True)
        else:
            meal.shopped_at = None
            items.update(is_checked=False, is_cleared=False)
            if new_status == PlannedMeal.STATUS_PLANNED and not items.exists():
                rebuild_items(meal)
        meal.save(update_fields=["status", "shopped_at", "updated_at"])


class PlannedMealViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAuthenticated]
    pagination_class = None  # lists are small; return plain arrays

    def get_serializer_class(self):
        if self.action == "list":
            return PlannedMealListSerializer
        return PlannedMealDetailSerializer

    def get_queryset(self):
        qs = PlannedMeal.objects.filter(
            created_by=effective_user(self.request)
        ).prefetch_related("meal_recipes__recipe", "extra_ingredients", "cooking_logs")

        status_filter = self.request.query_params.get("status")
        if status_filter:
            # Supports comma-separated values, e.g. ?status=planned,shopping
            statuses = [s.strip() for s in status_filter.split(",")]
            qs = qs.filter(status__in=statuses)

        is_template = self.request.query_params.get("template")
        if is_template == "true":
            qs = qs.filter(is_template=True)
        elif is_template == "false":
            qs = qs.filter(is_template=False)

        return qs

    def perform_create(self, serializer):
        extra = {"created_by": self.request.user}
        if serializer.validated_data.get("is_template"):
            extra["planned_date"] = None
        serializer.save(**extra)

    def perform_update(self, serializer):
        # A meal never turns into a template or back; save-as-template and
        # duplicate make copies instead.
        is_template = serializer.instance.is_template
        extra = {"planned_date": None} if is_template else {}
        serializer.save(is_template=is_template, **extra)

    # ── Add / remove recipes ─────────────────────────────────────────────────

    @action(detail=True, methods=["post"], url_path="add-recipe")
    def add_recipe(self, request, pk=None):
        meal = self.get_object()
        recipe_id = request.data.get("recipe_id")
        target_servings = request.data.get("target_servings") or None

        try:
            recipe = Recipe.objects.get(pk=recipe_id)
        except Recipe.DoesNotExist:
            return Response({"detail": "Recipe not found."}, status=status.HTTP_404_NOT_FOUND)

        order = meal.meal_recipes.count()
        meal_recipe, created = PlannedMealRecipe.objects.get_or_create(
            planned_meal=meal,
            recipe=recipe,
            defaults={"display_order": order, "target_servings": target_servings},
        )
        if created:
            meal_recipe.refresh_from_db()
            add_recipe_items(meal_recipe)
        elif target_servings is not None:
            old_target = meal_recipe.target_servings
            meal_recipe.target_servings = int(target_servings)
            meal_recipe.save(update_fields=["target_servings"])
            rescale_recipe_items(meal_recipe, old_target)

        return Response(
            PlannedMealDetailSerializer(meal, context={"request": request}).data
        )

    @action(
        detail=True,
        methods=["delete"],
        url_path=r"remove-recipe/(?P<recipe_id>\d+)",
    )
    def remove_recipe(self, request, pk=None, recipe_id=None):
        meal = self.get_object()
        PlannedMealRecipe.objects.filter(
            planned_meal=meal, recipe_id=recipe_id
        ).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    # ── Extra ingredients ────────────────────────────────────────────────────

    @action(detail=True, methods=["post"], url_path="extra-ingredients")
    def add_extra_ingredient(self, request, pk=None):
        meal = self.get_object()
        serializer = PlannedMealIngredientSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        add_extra_item(serializer.save(planned_meal=meal))
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(
        detail=True,
        methods=["delete"],
        url_path=r"extra-ingredients/(?P<ingredient_id>\d+)",
    )
    def remove_extra_ingredient(self, request, pk=None, ingredient_id=None):
        self.get_object().extra_ingredients.filter(pk=ingredient_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    # ── Shopping list generation ─────────────────────────────────────────────

    @action(detail=True, methods=["post"], url_path="generate-shopping-list")
    def generate_shopping_list(self, request, pk=None):
        """
        Rebuilds the generated items from the meal's recipes and extra
        ingredients, bringing back any that were removed.
        """
        meal = self.get_object()
        _reject_template(meal)
        with transaction.atomic():
            rebuild_items(meal)
        return Response(
            ShoppingItemSerializer(meal.shopping_items.all(), many=True).data,
            status=status.HTTP_201_CREATED,
        )

    # ── Moving between sections ──────────────────────────────────────────────

    @action(detail=True, methods=["post"], url_path="move")
    def move(self, request, pk=None):
        """
        Body: {status: planned | shopping | shopped}. Cooking uses advance-status.
        A cooked meal can only go back to shopped, which undoes the cook.
        """
        meal = self.get_object()
        _reject_template(meal)
        new_status = request.data.get("status")
        if meal.status == PlannedMeal.STATUS_COOKED and new_status == PlannedMeal.STATUS_SHOPPED:
            _undo_cooked(meal)
            return Response(PlannedMealListSerializer(self.get_object()).data)
        if meal.status == PlannedMeal.STATUS_COOKED or new_status not in (
            PlannedMeal.STATUS_PLANNED,
            PlannedMeal.STATUS_SHOPPING,
            PlannedMeal.STATUS_SHOPPED,
        ):
            raise ValidationError({"detail": "This meal can't be moved there."})
        _move_meal(meal, new_status)
        return Response(PlannedMealListSerializer(meal).data)

    @action(detail=False, methods=["post"], url_path="shop")
    def shop(self, request):
        """Body: {ids: [...]}. Put the ingredients of planned meals on the shopping list."""
        meals = _selected_meals(request, PlannedMeal.STATUS_PLANNED)
        with transaction.atomic():
            for meal in meals:
                _move_meal(meal, PlannedMeal.STATUS_SHOPPING)
        return Response({"ids": [meal.pk for meal in meals]})

    @action(detail=False, methods=["post"], url_path="mark-shopped")
    def mark_shopped(self, request):
        """Body: {ids: [...]}. Move planned or shopping meals to Ready to Cook."""
        meals = _selected_meals(
            request, PlannedMeal.STATUS_PLANNED, PlannedMeal.STATUS_SHOPPING
        )
        with transaction.atomic():
            for meal in meals:
                _move_meal(meal, PlannedMeal.STATUS_SHOPPED)
        return Response({"ids": [meal.pk for meal in meals]})

    @action(detail=False, methods=["post"], url_path="stop-shopping")
    def stop_shopping(self, request):
        """Body: {ids: [...]}. Take meals off the shopping list, back to planned."""
        meals = _selected_meals(request, PlannedMeal.STATUS_SHOPPING)
        with transaction.atomic():
            for meal in meals:
                _move_meal(meal, PlannedMeal.STATUS_PLANNED)
        return Response({"ids": [meal.pk for meal in meals]})

    @action(detail=False, methods=["post"], url_path="cook")
    def cook(self, request):
        """Body: {ids: [...]}. Mark ready-to-cook meals as cooked, with a cook log each."""
        meals = _selected_meals(request, PlannedMeal.STATUS_SHOPPED)
        with transaction.atomic():
            for meal in meals:
                _mark_cooked(meal, request.user)
        return Response({"ids": [meal.pk for meal in meals]})

    @action(detail=False, methods=["post"], url_path="remove")
    def remove(self, request):
        """Body: {ids: [...]}. Delete meals that haven't been cooked."""
        meals = _selected_meals(
            request,
            PlannedMeal.STATUS_PLANNED,
            PlannedMeal.STATUS_SHOPPING,
            PlannedMeal.STATUS_SHOPPED,
        )
        ids = [meal.pk for meal in meals]
        PlannedMeal.objects.filter(pk__in=ids).delete()
        return Response({"ids": ids})

    # ── Status advancement ───────────────────────────────────────────────────

    @action(detail=True, methods=["post"], url_path="advance-status")
    def advance_status(self, request, pk=None):
        """
        Advance the meal through:  planned → shopping → shopped → cooked
        Sets shopped_at when transitioning to 'shopped'.
        Creates a CookingLog when transitioning to 'cooked'.
        """
        meal = self.get_object()
        _reject_template(meal)
        transitions = {
            PlannedMeal.STATUS_PLANNED: PlannedMeal.STATUS_SHOPPING,
            PlannedMeal.STATUS_SHOPPING: PlannedMeal.STATUS_SHOPPED,
            PlannedMeal.STATUS_SHOPPED: PlannedMeal.STATUS_COOKED,
        }
        next_status = transitions.get(meal.status)
        if not next_status:
            return Response(
                {"detail": "Meal is already cooked."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if next_status == PlannedMeal.STATUS_COOKED:
            _mark_cooked(meal, request.user, request.data.get("notes", ""))
        else:
            _move_meal(meal, next_status)
        return Response(
            PlannedMealDetailSerializer(meal, context={"request": request}).data
        )

    # ── Copies ───────────────────────────────────────────────────────────────

    @action(detail=True, methods=["post"], url_path="duplicate")
    def duplicate(self, request, pk=None):
        """Create a fresh planned meal from a template or any existing meal."""
        source = self.get_object()
        copy = _copy_meal(
            source,
            user=request.user,
            planned_date=request.data.get("planned_date") or None,
            source_template=source if source.is_template else None,
        )
        return Response(
            PlannedMealDetailSerializer(copy, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["post"], url_path="save-as-template")
    def save_as_template(self, request, pk=None):
        """Copy a meal into a new template, leaving the meal as it was."""
        copy = _copy_meal(self.get_object(), user=request.user, is_template=True)
        return Response(
            PlannedMealDetailSerializer(copy, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class ShoppingItemViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = ShoppingItemSerializer
    pagination_class = None  # return plain array

    def get_queryset(self):
        qs = (
            ShoppingItem.objects.filter(user=effective_user(self.request))
            .select_related("planned_meal")
            .order_by("planned_meal", "added_at", "id")
        )
        if self.action != "list":
            return qs
        meal_id = self.request.query_params.get("meal", "")
        if meal_id.isdigit():
            return qs.filter(planned_meal_id=meal_id)
        return self._on_shopping_list(qs)

    @staticmethod
    def _on_shopping_list(qs):
        """Manual items, plus those of meals that are being or have been shopped."""
        return qs.filter(is_cleared=False).filter(
            dj_models.Q(planned_meal__isnull=True)
            | dj_models.Q(
                planned_meal__status__in=[
                    PlannedMeal.STATUS_SHOPPING,
                    PlannedMeal.STATUS_SHOPPED,
                ]
            )
        )

    def perform_create(self, serializer):
        # Guard against attaching an item to another user's meal (IDOR).
        meal = serializer.validated_data.get("planned_meal")
        if meal is not None and meal.created_by_id != self.request.user.id:
            raise PermissionDenied("You can only add items to your own meals.")
        _reject_template(meal)
        serializer.save(user=self.request.user, is_auto_generated=False)

    def perform_update(self, serializer):
        extra = {"planned_meal": serializer.instance.planned_meal}
        if serializer.validated_data.get("is_checked") is False:
            # Unticking a cleared item means it still needs buying.
            extra["is_cleared"] = False
        serializer.save(**extra)

    def perform_destroy(self, instance):
        with transaction.atomic():
            instance.delete()
            _finish_shopped_meals(self.request.user)

    @action(detail=False, methods=["post"], url_path="clear-checked")
    @transaction.atomic
    def clear_checked(self, request):
        checked = self._on_shopping_list(
            ShoppingItem.objects.filter(user=request.user, is_checked=True)
        )
        # Meals keep their ingredients; only the shopping list forgets them.
        cleared = checked.filter(planned_meal__isnull=False).update(is_cleared=True)
        deleted, _ = checked.filter(planned_meal__isnull=True).delete()
        ready = _finish_shopped_meals(request.user)
        return Response(
            {"deleted": deleted + cleared, "ready": [meal.display_name for meal in ready]}
        )

    @action(detail=False, methods=["post"], url_path="bulk-check")
    def bulk_check(self, request):
        ids = request.data.get("ids", [])
        checked = request.data.get("checked", True)
        updated = ShoppingItem.objects.filter(
            user=request.user, id__in=ids
        ).update(is_checked=checked)
        return Response({"updated": updated})


class CookingLogViewSet(viewsets.ModelViewSet):
    """Create / edit-notes / delete cooking logs for the user's own meals.

    Logs are also created automatically when a meal advances to 'cooked'
    (see PlannedMealViewSet.advance_status); this viewset lets users record
    additional cooks and manage the history manually.
    """

    permission_classes = [permissions.IsAuthenticated]
    serializer_class = CookingLogSerializer
    pagination_class = None
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        return CookingLog.objects.filter(user=effective_user(self.request)).select_related(
            "planned_meal"
        )

    def perform_create(self, serializer):
        meal = serializer.validated_data.get("planned_meal")
        if meal is None or meal.created_by_id != self.request.user.id:
            raise PermissionDenied("You can only log cooks for your own meals.")
        _reject_template(meal)
        serializer.save(user=self.request.user)

    def perform_update(self, serializer):
        # Only notes are editable; ignore any attempt to reassign the meal.
        serializer.save(planned_meal=serializer.instance.planned_meal)
