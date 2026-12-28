"""The meals and shopping list, in the shape Home Assistant needs."""

from datetime import datetime, timedelta, timezone as dt_timezone
from pathlib import Path

from django.conf import settings
from django.db.models import Count, Q
from django.utils import timezone

from apps.planner.aisles import AISLES, aisle_for
from apps.planner.models import PlannedMeal, ShoppingItem
from apps.planner.services import on_shopping_list

COOKED_DAYS = 60


def shopping_list(user):
    """One entry per ingredient, like the web app's aisle view."""
    merged = {}
    items = (
        on_shopping_list(ShoppingItem.objects.filter(user=user))
        .select_related("planned_meal")
        .order_by("added_at", "id")
    )
    for item in items:
        name = item.ingredient_name.strip()
        entry = merged.setdefault(
            name.lower(),
            {
                "uid": name.lower(),
                "name": name,
                "aisle": aisle_for(name),
                "checked": True,
                "ids": [],
                "amounts": {},
                "meals": [],
            },
        )
        entry["ids"].append(item.pk)
        entry["checked"] = entry["checked"] and item.is_checked
        if item.quantity:
            entry["amounts"][item.unit] = entry["amounts"].get(item.unit, 0) + item.quantity
        if item.planned_meal and item.planned_meal.display_name not in entry["meals"]:
            entry["meals"].append(item.planned_meal.display_name)

    for entry in merged.values():
        entry["amount"] = " + ".join(
            f"{total.normalize():f} {unit}".strip()
            for unit, total in entry.pop("amounts").items()
        )
    return sorted(merged.values(), key=lambda e: (AISLES.index(e["aisle"]), e["uid"]))


def _meal(meal):
    return {
        "id": meal.pk,
        "name": meal.display_name,
        "status": meal.status,
        "date": meal.planned_date,
        "shopped_at": meal.shopped_at,
        "recipes": [mr.recipe.title for mr in meal.meal_recipes.all()],
        "items": meal.items,
        "items_left": meal.items_left,
    }


def _last_backup():
    """When the server's backup job last succeeded, from the file it touches."""
    try:
        modified = Path(settings.BACKUP_STATUS_FILE).stat().st_mtime
    except OSError:
        return None
    return datetime.fromtimestamp(modified, dt_timezone.utc)


def state_for(user):
    mine = PlannedMeal.objects.filter(created_by=user).prefetch_related("meal_recipes__recipe")
    since = timezone.localdate() - timedelta(days=COOKED_DAYS)
    meals = mine.filter(is_template=False).annotate(
        items=Count("shopping_items"),
        items_left=Count("shopping_items", filter=Q(shopping_items__is_checked=False)),
    )
    recent = meals.exclude(status=PlannedMeal.STATUS_COOKED) | meals.filter(
        status=PlannedMeal.STATUS_COOKED, planned_date__gte=since
    )
    return {
        "shopping": shopping_list(user),
        "meals": [_meal(meal) for meal in recent],
        "templates": [
            {"id": meal.pk, "name": meal.display_name} for meal in mine.filter(is_template=True)
        ],
        "last_backup": _last_backup(),
    }
