import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [("planner", "0002_plannedmeal_source_template")]

    operations = [
        migrations.AddField(
            model_name="plannedmeal",
            name="instructions",
            field=models.TextField(blank=True, default=""),
            preserve_default=False,
        ),
        migrations.CreateModel(
            name="PlannedMealIngredient",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True, primary_key=True, serialize=False, verbose_name="ID"
                    ),
                ),
                ("name", models.CharField(max_length=200)),
                (
                    "quantity",
                    models.DecimalField(blank=True, decimal_places=3, max_digits=10, null=True),
                ),
                ("unit", models.CharField(blank=True, max_length=50)),
                (
                    "planned_meal",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="extra_ingredients",
                        to="planner.plannedmeal",
                    ),
                ),
            ],
            options={"ordering": ["id"]},
        ),
    ]
