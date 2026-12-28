from rest_framework import serializers

from apps.planner.aisles import aisle_for
from apps.planner.models import (
    CookingLog,
    PlannedMeal,
    PlannedMealIngredient,
    PlannedMealRecipe,
    ShoppingItem,
)
from apps.recipes.serializers import RecipeListSerializer


class PlannedMealRecipeSerializer(serializers.ModelSerializer):
    recipe = RecipeListSerializer(read_only=True)
    recipe_id = serializers.PrimaryKeyRelatedField(
        source="recipe",
        queryset=__import__("apps.recipes.models", fromlist=["Recipe"]).Recipe.objects.all(),
        write_only=True,
    )

    class Meta:
        model = PlannedMealRecipe
        fields = ["id", "recipe", "recipe_id", "display_order", "target_servings"]


class PlannedMealIngredientSerializer(serializers.ModelSerializer):
    class Meta:
        model = PlannedMealIngredient
        fields = ["id", "name", "quantity", "unit"]


class PlannedMealListSerializer(serializers.ModelSerializer):
    """Lightweight representation for overview lists."""

    display_name = serializers.SerializerMethodField()
    recipe_count = serializers.IntegerField(source="meal_recipes.count", read_only=True)
    last_cooked_at = serializers.SerializerMethodField()

    class Meta:
        model = PlannedMeal
        fields = [
            "id", "name", "display_name", "planned_date", "status",
            "is_template", "source_template", "shopped_at", "last_cooked_at",
            "recipe_count", "created_at",
        ]

    def get_last_cooked_at(self, obj: PlannedMeal):
        return max((log.cooked_at for log in obj.cooking_logs.all()), default=None)

    def get_display_name(self, obj: PlannedMeal) -> str:
        return obj.display_name


class CookingLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = CookingLog
        fields = ["id", "planned_meal", "cooked_at", "notes"]
        read_only_fields = ["cooked_at"]


class PlannedMealDetailSerializer(serializers.ModelSerializer):
    """Full representation including nested recipes and cooking history."""

    display_name = serializers.SerializerMethodField()
    meal_recipes = PlannedMealRecipeSerializer(many=True, read_only=True)
    extra_ingredients = PlannedMealIngredientSerializer(many=True, read_only=True)
    cooking_logs = CookingLogSerializer(many=True, read_only=True)
    cooked_count = serializers.IntegerField(source="cooking_logs.count", read_only=True)

    class Meta:
        model = PlannedMeal
        fields = [
            "id", "name", "display_name", "planned_date", "status",
            "is_template", "source_template", "notes", "instructions", "shopped_at",
            "meal_recipes", "extra_ingredients", "cooking_logs", "cooked_count",
            "created_at", "updated_at",
        ]
        read_only_fields = ["status", "source_template", "shopped_at"]

    def get_display_name(self, obj: PlannedMeal) -> str:
        return obj.display_name


class ShoppingItemSerializer(serializers.ModelSerializer):
    planned_meal_name = serializers.SerializerMethodField()
    aisle = serializers.SerializerMethodField()

    class Meta:
        model = ShoppingItem
        fields = [
            "id", "planned_meal", "planned_meal_name",
            "ingredient_name", "quantity", "unit", "aisle",
            "is_checked", "is_auto_generated", "added_at",
        ]
        read_only_fields = ["is_auto_generated", "added_at", "planned_meal_name"]

    def get_aisle(self, obj: ShoppingItem) -> str:
        return aisle_for(obj.ingredient_name)

    def get_planned_meal_name(self, obj: ShoppingItem) -> str | None:
        if obj.planned_meal_id:
            return obj.planned_meal.display_name
        return None



