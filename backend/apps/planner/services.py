"""What can happen to planned meals and their shopping items."""

from django.db import models as dj_models, transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.planner.ingredients import rebuild_items
from apps.planner.models import (
    CookingLog,
    PlannedMeal,
    PlannedMealIngredient,
    PlannedMealRecipe,
    ShoppingItem,
)


def reject_template(meal):
    """Templates can only be copied; shopping and cooking happen on the copy."""
    if meal is not None and meal.is_template:
        raise ValidationError(
            {"detail": "Templates can't be shopped or cooked. Add a copy to Planned first."}
        )


def copy_meal(source, *, user, **fields):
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


def mark_cooked(meal, user, notes=""):
    with transaction.atomic():
        meal.status = PlannedMeal.STATUS_COOKED
        meal.save(update_fields=["status", "updated_at"])
        CookingLog.objects.create(user=user, planned_meal=meal, notes=notes)


def undo_cooked(meal):
    """Put a cooked meal back in Ready to Cook, as if it had not been cooked."""
    with transaction.atomic():
        meal.status = PlannedMeal.STATUS_SHOPPED
        meal.save(update_fields=["status", "updated_at"])
        log = meal.cooking_logs.order_by("-cooked_at").first()
        # A log with notes is something the user wrote, so it stays.
        if log and not log.notes:
            log.delete()


def finish_shopped_meals(user):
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


def move_meal(meal, new_status):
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


def on_shopping_list(items):
    """Manual items, plus those of meals that are being or have been shopped."""
    return items.filter(is_cleared=False).filter(
        dj_models.Q(planned_meal__isnull=True)
        | dj_models.Q(
            planned_meal__status__in=[
                PlannedMeal.STATUS_SHOPPING,
                PlannedMeal.STATUS_SHOPPED,
            ]
        )
    )


@transaction.atomic
def clear_items(user, items):
    """
    Take bought items off the shopping list. Meals keep their ingredients.
    Returns how many were cleared and the meals that became ready to cook.
    """
    items = on_shopping_list(items)
    cleared = items.filter(planned_meal__isnull=False).update(is_cleared=True)
    deleted, _ = items.filter(planned_meal__isnull=True).delete()
    return cleared + deleted, finish_shopped_meals(user)
