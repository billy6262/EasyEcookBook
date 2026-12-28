"""
Keeps each planned meal's ingredient list in step with its recipes and extras.

The list is stored as ShoppingItems from the start. They only show up on the
user's shopping list once the meal is being shopped for.
"""

import decimal

from apps.planner.models import PlannedMeal, PlannedMealRecipe, ShoppingItem


def _scaled(meal_recipe, quantity):
    if quantity is None:
        return None
    base = meal_recipe.recipe.servings or 1
    target = meal_recipe.target_servings or base
    return (quantity * decimal.Decimal(target) / decimal.Decimal(base)).quantize(
        decimal.Decimal("0.001"), rounding=decimal.ROUND_HALF_UP
    )


def add_recipe_items(meal_recipe):
    meal = meal_recipe.planned_meal
    if meal.is_template:
        return
    ShoppingItem.objects.bulk_create(
        ShoppingItem(
            user_id=meal.created_by_id,
            planned_meal=meal,
            meal_recipe=meal_recipe,
            ingredient_name=ri.ingredient.name,
            quantity=_scaled(meal_recipe, ri.quantity),
            unit=ri.unit,
            is_auto_generated=True,
        )
        for ri in meal_recipe.recipe.ingredients.select_related("ingredient")
    )


def add_extra_item(extra):
    meal = extra.planned_meal
    if meal.is_template:
        return
    ShoppingItem.objects.create(
        user_id=meal.created_by_id,
        planned_meal=meal,
        extra_ingredient=extra,
        ingredient_name=extra.name,
        quantity=extra.quantity,
        unit=extra.unit,
        is_auto_generated=True,
    )


def rescale_recipe_items(meal_recipe, old_target):
    """Adjust amounts after a servings change, keeping ticks and removed items."""
    base = meal_recipe.recipe.servings or 1
    old = decimal.Decimal(old_target or base)
    new = decimal.Decimal(meal_recipe.target_servings or base)
    unscaled = {
        (ri.ingredient.name, ri.unit, _quantity_at(ri.quantity, old, base)): ri.quantity
        for ri in meal_recipe.recipe.ingredients.select_related("ingredient")
    }
    for item in meal_recipe.shopping_items.exclude(quantity=None):
        # Prefer the recipe's own amount so repeated changes don't add up rounding.
        original = unscaled.get((item.ingredient_name, item.unit, item.quantity))
        item.quantity = (
            _scaled(meal_recipe, original)
            if original is not None
            else (item.quantity * new / old).quantize(decimal.Decimal("0.001"))
        )
        item.save(update_fields=["quantity"])


def _quantity_at(quantity, target, base):
    if quantity is None:
        return None
    return (quantity * target / decimal.Decimal(base)).quantize(
        decimal.Decimal("0.001"), rounding=decimal.ROUND_HALF_UP
    )


def rebuild_items(meal):
    """Recreate every generated item. Hand-typed items are left alone."""
    ShoppingItem.objects.filter(planned_meal=meal, is_auto_generated=True).delete()
    for meal_recipe in meal.meal_recipes.select_related("recipe", "planned_meal"):
        add_recipe_items(meal_recipe)
    for extra in meal.extra_ingredients.select_related("planned_meal"):
        add_extra_item(extra)


def refresh_recipe(recipe):
    """A recipe's ingredients changed: update meals that aren't being shopped yet."""
    for meal_recipe in PlannedMealRecipe.objects.filter(
        recipe=recipe,
        planned_meal__status=PlannedMeal.STATUS_PLANNED,
        planned_meal__is_template=False,
    ).select_related("recipe", "planned_meal"):
        meal_recipe.shopping_items.all().delete()
        add_recipe_items(meal_recipe)
