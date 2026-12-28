from django.db import migrations


def split_active_templates(apps, schema_editor):
    """
    Templates used to be shopped and cooked directly. Move any cycle in progress
    onto a separate meal, so every template goes back to being only a template.
    """
    PlannedMeal = apps.get_model("planner", "PlannedMeal")
    PlannedMealRecipe = apps.get_model("planner", "PlannedMealRecipe")
    ShoppingItem = apps.get_model("planner", "ShoppingItem")
    CookingLog = apps.get_model("planner", "CookingLog")

    for template in PlannedMeal.objects.filter(is_template=True):
        items = ShoppingItem.objects.filter(planned_meal=template)

        if template.status == "planned":
            # Left over from a finished cycle. Generated items can be rebuilt from
            # the recipes; hand-typed ones stay on the list as manual items.
            items.filter(is_auto_generated=True).delete()
            items.update(planned_meal=None)
        else:
            meal = PlannedMeal.objects.create(
                name=template.name,
                planned_date=template.planned_date,
                status=template.status,
                shopped_at=template.shopped_at,
                notes=template.notes,
                source_template=template,
                created_by_id=template.created_by_id,
            )
            for mr in PlannedMealRecipe.objects.filter(planned_meal=template):
                PlannedMealRecipe.objects.create(
                    planned_meal=meal,
                    recipe_id=mr.recipe_id,
                    display_order=mr.display_order,
                    target_servings=mr.target_servings,
                )
            items.update(planned_meal=meal)
            if template.status == "cooked":
                CookingLog.objects.filter(planned_meal=template).update(planned_meal=meal)

        PlannedMeal.objects.filter(pk=template.pk).update(
            status="planned", shopped_at=None, planned_date=None
        )


class Migration(migrations.Migration):

    dependencies = [("planner", "0003_template_extras")]

    operations = [migrations.RunPython(split_active_templates, migrations.RunPython.noop)]
