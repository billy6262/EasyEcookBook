import decimal

from django.db import migrations


def link_ingredients(apps, schema_editor):
    """
    Give planned and shopping meals without one an ingredient list, and link generated items to
    the recipe or extra they came from. Planned meals that already had items on
    the shopping list become "shopping", so nothing disappears from that list.
    """
    PlannedMeal = apps.get_model("planner", "PlannedMeal")
    ShoppingItem = apps.get_model("planner", "ShoppingItem")

    for meal in PlannedMeal.objects.filter(is_template=False):
        items = ShoppingItem.objects.filter(planned_meal=meal)
        had_items = items.exists()
        unlinked = list(items.filter(is_auto_generated=True).order_by("added_at", "id"))

        def take(name, unit):
            for i, item in enumerate(unlinked):
                if item.ingredient_name == name and item.unit == unit:
                    return unlinked.pop(i)
            return None

        build = meal.status in ("planned", "shopping") and not had_items
        for mr in meal.meal_recipes.select_related("recipe"):
            base = mr.recipe.servings or 1
            scale = decimal.Decimal(mr.target_servings or base) / decimal.Decimal(base)
            for ri in mr.recipe.ingredients.select_related("ingredient"):
                if build:
                    ShoppingItem.objects.create(
                        user_id=meal.created_by_id,
                        planned_meal=meal,
                        meal_recipe=mr,
                        ingredient_name=ri.ingredient.name,
                        quantity=None
                        if ri.quantity is None
                        else (ri.quantity * scale).quantize(decimal.Decimal("0.001")),
                        unit=ri.unit,
                        is_auto_generated=True,
                    )
                elif item := take(ri.ingredient.name, ri.unit):
                    item.meal_recipe = mr
                    item.save(update_fields=["meal_recipe"])

        for extra in meal.extra_ingredients.all():
            if build:
                ShoppingItem.objects.create(
                    user_id=meal.created_by_id,
                    planned_meal=meal,
                    extra_ingredient=extra,
                    ingredient_name=extra.name,
                    quantity=extra.quantity,
                    unit=extra.unit,
                    is_auto_generated=True,
                )
            elif item := take(extra.name, extra.unit):
                item.extra_ingredient = extra
                item.save(update_fields=["extra_ingredient"])

        if meal.status == "planned" and had_items:
            PlannedMeal.objects.filter(pk=meal.pk).update(status="shopping")


class Migration(migrations.Migration):

    dependencies = [
        ("planner", "0005_shopping_item_source"),
        ("recipes", "0007_comment_is_hidden_recipe_is_hidden"),
    ]

    operations = [migrations.RunPython(link_ingredients, migrations.RunPython.noop)]
