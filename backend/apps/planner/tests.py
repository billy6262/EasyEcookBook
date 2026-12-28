from importlib import import_module

from django.apps import apps
from django.contrib.auth import get_user_model
from django.test import SimpleTestCase
from rest_framework.test import APITestCase

from apps.planner.aisles import AISLES, aisle_for
from apps.planner.models import CookingLog, PlannedMeal, PlannedMealIngredient, ShoppingItem
from apps.recipes.models import Ingredient, Recipe, RecipeIngredient

User = get_user_model()


class TemplateTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="cook@example.com", password="test-password")
        self.client.force_authenticate(self.user)
        self.recipe = Recipe.objects.create(title="Ribs", servings=4, created_by=self.user)
        RecipeIngredient.objects.create(
            recipe=self.recipe, ingredient=Ingredient.objects.create(name="Ribs"), quantity=2
        )
        self.template = self.make_meal(is_template=True)

    def make_meal(self, **fields):
        meal = PlannedMeal.objects.create(
            name="Sunday", instructions="Set the table", created_by=self.user, **fields
        )
        meal.meal_recipes.create(recipe=self.recipe, target_servings=8)
        PlannedMealIngredient.objects.create(planned_meal=meal, name="Rolls", quantity=12)
        return meal

    def url(self, meal, action=""):
        return f"/api/planner/meals/{meal.pk}/" + (f"{action}/" if action else "")

    def test_template_cannot_be_shopped_or_cooked(self):
        for action in ("advance-status", "generate-shopping-list"):
            self.assertEqual(self.client.post(self.url(self.template, action)).status_code, 400)
        for path, data in (
            ("shopping", {"ingredient_name": "Salt"}),
            ("cooking-logs", {"notes": ""}),
        ):
            response = self.client.post(
                f"/api/planner/{path}/", {**data, "planned_meal": self.template.pk}
            )
            self.assertEqual(response.status_code, 400)
        self.template.refresh_from_db()
        self.assertEqual(self.template.status, "planned")
        self.assertFalse(ShoppingItem.objects.exists() or CookingLog.objects.exists())

    def test_status_and_template_flag_cannot_be_patched(self):
        self.client.patch(self.url(self.template), {"status": "shopped", "is_template": False})
        self.template.refresh_from_db()
        self.assertEqual((self.template.status, self.template.is_template), ("planned", True))

    def test_copy_has_its_own_life_cycle(self):
        copy_id = self.client.post(self.url(self.template, "duplicate")).data["id"]
        copy = PlannedMeal.objects.get(pk=copy_id)
        self.assertEqual((copy.is_template, copy.source_template), (False, self.template))
        self.assertEqual(copy.instructions, "Set the table")
        self.assertEqual(copy.meal_recipes.get().target_servings, 8)

        self.client.post(self.url(copy, "generate-shopping-list"))
        self.assertEqual(
            {i.ingredient_name: int(i.quantity) for i in copy.shopping_items.all()},
            {"Ribs": 4, "Rolls": 12},
        )
        for _ in range(3):
            self.assertEqual(self.client.post(self.url(copy, "advance-status")).status_code, 200)
        copy.extra_ingredients.all().delete()
        copy.refresh_from_db()
        self.template.refresh_from_db()
        self.assertEqual((copy.status, self.template.status), ("cooked", "planned"))
        self.assertEqual(self.template.extra_ingredients.count(), 1)

        self.template.delete()
        self.assertTrue(PlannedMeal.objects.filter(pk=copy_id).exists())

    def test_save_as_template_leaves_the_meal_alone(self):
        meal = self.make_meal(status="shopped")
        response = self.client.post(self.url(meal, "save-as-template"))
        meal.refresh_from_db()
        self.assertEqual((meal.status, meal.is_template), ("shopped", False))
        self.assertNotEqual(response.data["id"], meal.pk)
        self.assertTrue(response.data["is_template"])
        self.assertEqual(response.data["status"], "planned")
        self.assertEqual(response.data["extra_ingredients"][0]["name"], "Rolls")

    def test_edit_extras(self):
        response = self.client.post(
            self.url(self.template, "extra-ingredients"), {"name": "Butter", "unit": "stick"}
        )
        self.assertEqual(response.status_code, 201)
        url = self.url(self.template, f"extra-ingredients/{response.data['id']}")
        self.assertEqual(self.client.delete(url).status_code, 204)
        self.assertEqual(self.template.extra_ingredients.count(), 1)

        other = User.objects.create_user(email="other@example.com", password="test-password")
        self.client.force_authenticate(other)
        response = self.client.post(self.url(self.template, "extra-ingredients"), {"name": "X"})
        self.assertEqual(response.status_code, 404)

    def test_migration_splits_active_templates(self):
        active = self.make_meal(is_template=True, status="shopping")
        for meal in (self.template, active):
            for auto in (True, False):
                ShoppingItem.objects.create(
                    user=self.user, planned_meal=meal, ingredient_name="x", is_auto_generated=auto
                )
        migration = import_module("apps.planner.migrations.0004_split_active_templates")
        migration.split_active_templates(apps, None)

        active.refresh_from_db()
        copy = PlannedMeal.objects.get(source_template=active)
        self.assertEqual((active.status, copy.status), ("planned", "shopping"))
        self.assertEqual(copy.shopping_items.count(), 2)
        self.assertEqual(ShoppingItem.objects.filter(planned_meal=None).count(), 1)
        self.assertFalse(ShoppingItem.objects.filter(planned_meal__is_template=True).exists())


class IngredientListTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="cook@example.com", password="test-password")
        self.client.force_authenticate(self.user)
        self.ribs = self.make_recipe("Ribs", 2)
        self.tart = self.make_recipe("Lemon", 3)
        self.meal_id = self.client.post("/api/planner/meals/", {"name": "Sunday"}).data["id"]
        self.add_recipe(self.ribs)

    def make_recipe(self, ingredient, quantity):
        recipe = Recipe.objects.create(title=ingredient, servings=4, created_by=self.user)
        RecipeIngredient.objects.create(
            recipe=recipe,
            ingredient=Ingredient.objects.create(name=ingredient),
            quantity=quantity,
        )
        return recipe

    def post(self, path, data=None):
        return self.client.post(f"/api/planner/{path}/", data or {}, format="json")

    def add_recipe(self, recipe, servings=None):
        return self.post(
            f"meals/{self.meal_id}/add-recipe",
            {"recipe_id": recipe.pk, "target_servings": servings},
        )

    def items(self, **params):
        data = self.client.get("/api/planner/shopping/", params).data
        return {i["ingredient_name"]: float(i["quantity"] or 0) for i in data}

    def meal_items(self):
        return self.items(meal=self.meal_id)

    def test_list_follows_the_meal_without_reaching_the_shopping_list(self):
        self.assertEqual(self.meal_items(), {"Ribs": 2})
        self.add_recipe(self.tart, 8)
        extra = self.post(f"meals/{self.meal_id}/extra-ingredients", {"name": "Rolls"}).data
        self.assertEqual(self.meal_items(), {"Ribs": 2, "Lemon": 6, "Rolls": 0})
        self.assertEqual(self.items(), {})

        self.client.delete(f"/api/planner/meals/{self.meal_id}/remove-recipe/{self.ribs.pk}/")
        self.client.delete(
            f"/api/planner/meals/{self.meal_id}/extra-ingredients/{extra['id']}/"
        )
        self.assertEqual(self.meal_items(), {"Lemon": 6})

    def test_servings_change_keeps_removed_items_removed(self):
        self.add_recipe(self.tart)
        self.client.put(
            f"/api/recipes/{self.ribs.pk}/ingredients/",
            [{"ingredient_name": "Ribs", "quantity": 1}, {"ingredient_name": "Salt"}],
            format="json",
        )
        self.assertEqual(self.meal_items(), {"Ribs": 1, "Salt": 0, "Lemon": 3})
        ShoppingItem.objects.get(ingredient_name="Salt").delete()
        for servings in (3, 7, 8):
            self.add_recipe(self.ribs, servings)
        self.assertEqual(self.meal_items(), {"Ribs": 2, "Lemon": 3})

    def test_shop_only_affects_own_planned_meals(self):
        other = User.objects.create_user(email="other@example.com", password="test-password")
        theirs = PlannedMeal.objects.create(name="Theirs", created_by=other)
        template = PlannedMeal.objects.create(is_template=True, created_by=self.user)
        ids = [self.meal_id, theirs.pk, template.pk]
        self.assertEqual(self.post("meals/shop", {"ids": ids}).data, {"ids": [self.meal_id]})
        self.assertEqual(self.items(), {"Ribs": 2})
        theirs.refresh_from_db()
        template.refresh_from_db()
        self.assertEqual({theirs.status, template.status}, {"planned"})
        self.assertEqual(self.post("meals/shop", {"ids": "x"}).status_code, 400)

    def test_clearing_the_shopping_list_keeps_the_meal_ingredients(self):
        self.post("meals/shop", {"ids": [self.meal_id]})
        self.post("shopping", {"ingredient_name": "Soap"})
        ShoppingItem.objects.update(is_checked=True)
        self.post("shopping/clear-checked")
        self.assertEqual(self.items(), {})
        self.assertEqual(self.meal_items(), {"Ribs": 2})
        self.assertFalse(ShoppingItem.objects.filter(ingredient_name="Soap").exists())

    def test_move(self):
        move = f"meals/{self.meal_id}/move"
        self.assertEqual(self.post(move, {"status": "shopped"}).data["status"], "shopped")
        self.assertEqual(self.items(), {})
        self.assertTrue(ShoppingItem.objects.get().is_checked)

        self.post(move, {"status": "planned"})
        meal = PlannedMeal.objects.get(pk=self.meal_id)
        self.assertEqual((meal.status, meal.shopped_at), ("planned", None))
        self.assertFalse(ShoppingItem.objects.get().is_checked)

        ShoppingItem.objects.all().delete()
        self.post(move, {"status": "shopped"})
        self.post(move, {"status": "planned"})
        self.assertEqual(self.meal_items(), {"Ribs": 2})

        self.assertEqual(self.post(move, {"status": "cooked"}).status_code, 400)
        PlannedMeal.objects.filter(pk=self.meal_id).update(is_template=True)
        self.assertEqual(self.post(move, {"status": "shopped"}).status_code, 400)

    def test_cook_and_remove_only_affect_own_ready_meals(self):
        other = User.objects.create_user(email="other@example.com", password="test-password")
        make = lambda **kw: PlannedMeal.objects.create(**{"created_by": self.user, **kw}).pk
        ready, second = make(status="shopped"), make(status="shopped")
        theirs = make(status="shopped", created_by=other)
        template = make(status="shopped", is_template=True)
        cooked = make(status="cooked")
        ids = [ready, theirs, template, cooked]

        self.assertEqual(self.post("meals/cook", {"ids": ids}).data, {"ids": [ready]})
        self.assertEqual(PlannedMeal.objects.get(pk=ready).status, "cooked")
        self.assertEqual(CookingLog.objects.get().planned_meal_id, ready)

        removed = self.post("meals/remove", {"ids": [*ids, second]})
        self.assertEqual(removed.data, {"ids": [second]})
        self.assertFalse(PlannedMeal.objects.filter(pk=second).exists())
        self.assertEqual(PlannedMeal.objects.filter(pk__in=ids).count(), 4)
        self.assertEqual(self.post("meals/remove", {}).status_code, 400)

    def test_meal_becomes_ready_once_everything_is_ticked_and_cleared(self):
        self.add_recipe(self.tart)
        other_id = self.post("meals", {"name": "Other"}).data["id"]
        self.post(f"meals/{other_id}/add-recipe", {"recipe_id": self.ribs.pk})
        empty = PlannedMeal.objects.create(status="shopping", created_by=self.user)
        self.post("meals/shop", {"ids": [self.meal_id, other_id]})
        status_of = lambda pk: PlannedMeal.objects.get(pk=pk).status
        mine = ShoppingItem.objects.filter(planned_meal=self.meal_id)
        tick = lambda item, on=True: self.client.patch(
            f"/api/planner/shopping/{item.pk}/", {"is_checked": on}, format="json"
        )

        ribs, lemon = mine.get(ingredient_name="Ribs"), mine.get(ingredient_name="Lemon")
        tick(ribs)
        self.assertEqual(self.post("shopping/clear-checked").data["ready"], [])
        tick(lemon)
        self.assertEqual(status_of(self.meal_id), "shopping")

        # Unticking a cleared item puts it back on the list and holds the meal.
        tick(ribs, False)
        self.assertEqual(self.post("shopping/clear-checked").data["ready"], [])
        self.assertEqual(status_of(self.meal_id), "shopping")
        tick(ribs)
        self.assertEqual(self.post("shopping/clear-checked").data["ready"], ["Sunday"])

        meal = PlannedMeal.objects.get(pk=self.meal_id)
        self.assertEqual(meal.status, "shopped")
        self.assertIsNotNone(meal.shopped_at)
        self.assertEqual((status_of(other_id), status_of(empty.pk)), ("shopping", "shopping"))
        self.assertFalse(ShoppingItem.objects.get(planned_meal=other_id).is_checked)
        self.assertEqual(self.items(), {"Ribs": 2})

    def test_removing_the_last_item_to_buy_finishes_the_meal(self):
        self.add_recipe(self.tart)
        self.post("meals/shop", {"ids": [self.meal_id]})
        ShoppingItem.objects.filter(ingredient_name="Ribs").update(is_checked=True)
        self.post("shopping/clear-checked")
        lemon = ShoppingItem.objects.get(ingredient_name="Lemon")
        self.client.delete(f"/api/planner/shopping/{lemon.pk}/")
        self.assertEqual(PlannedMeal.objects.get(pk=self.meal_id).status, "shopped")

    def test_bulk_mark_shopped_and_stop_shopping(self):
        other = User.objects.create_user(email="other@example.com", password="test-password")
        theirs = PlannedMeal.objects.create(status="shopping", created_by=other)
        shopping = PlannedMeal.objects.create(status="shopping", created_by=self.user)
        cooked = PlannedMeal.objects.create(status="cooked", created_by=self.user)
        ids = [self.meal_id, theirs.pk, shopping.pk, cooked.pk]

        stopped = self.post("meals/stop-shopping", {"ids": ids}).data["ids"]
        self.assertEqual(stopped, [shopping.pk])
        self.post("meals/shop", {"ids": [shopping.pk]})
        marked = self.post("meals/mark-shopped", {"ids": ids}).data["ids"]
        self.assertCountEqual(marked, [self.meal_id, shopping.pk])
        theirs.refresh_from_db()
        cooked.refresh_from_db()
        self.assertEqual((theirs.status, cooked.status), ("shopping", "cooked"))

    def test_undo_cooked(self):
        self.post(f"meals/{self.meal_id}/move", {"status": "shopped"})
        self.post("meals/cook", {"ids": [self.meal_id]})
        listed = self.client.get("/api/planner/meals/", {"status": "cooked"}).data
        self.assertEqual([m["id"] for m in listed], [self.meal_id])
        self.assertIsNotNone(listed[0]["last_cooked_at"])

        move = f"meals/{self.meal_id}/move"
        self.assertEqual(self.post(move, {"status": "planned"}).status_code, 400)
        undone = self.post(move, {"status": "shopped"}).data
        self.assertEqual((undone["status"], undone["last_cooked_at"]), ("shopped", None))
        self.assertFalse(CookingLog.objects.exists())

        self.post(f"meals/{self.meal_id}/advance-status", {"notes": "Great"})
        self.post(move, {"status": "shopped"})
        self.assertEqual(CookingLog.objects.get().notes, "Great")

    def test_edit_name_and_date(self):
        url = f"/api/planner/meals/{self.meal_id}/"
        data = self.client.patch(url, {"name": "Roast", "planned_date": "2027-01-02"}).data
        self.assertEqual((data["name"], data["planned_date"]), ("Roast", "2027-01-02"))
        self.assertEqual(self.client.patch(url, {"name": ""}).data["display_name"], "Ribs")
        self.assertIsNone(
            self.client.patch(url, {"planned_date": None}, format="json").data["planned_date"]
        )
        template = PlannedMeal.objects.create(is_template=True, created_by=self.user)
        data = self.client.patch(
            f"/api/planner/meals/{template.pk}/", {"name": "T", "planned_date": "2027-01-02"}
        ).data
        self.assertEqual((data["name"], data["planned_date"]), ("T", None))

    def test_migration_links_and_builds(self):
        self.add_recipe(self.tart)
        ShoppingItem.objects.update(meal_recipe=None)
        fresh = PlannedMeal.objects.create(name="Fresh", created_by=self.user)
        fresh.meal_recipes.create(recipe=self.ribs, target_servings=8)
        empty = PlannedMeal.objects.create(name="E", status="shopping", created_by=self.user)
        empty.meal_recipes.create(recipe=self.ribs)
        migration = import_module("apps.planner.migrations.0006_link_ingredients")
        migration.link_ingredients(apps, None)

        listed = PlannedMeal.objects.get(pk=self.meal_id)
        self.assertEqual(listed.status, "shopping")
        self.assertFalse(listed.shopping_items.filter(meal_recipe=None).exists())
        self.assertEqual(empty.shopping_items.get().quantity, 2)
        fresh.refresh_from_db()
        self.assertEqual((fresh.status, fresh.shopping_items.get().quantity), ("planned", 4))


class AisleTests(SimpleTestCase):
    def test_guesses(self):
        for name, aisle in {
            "Green beans": "Produce",
            "garlic cloves": "Produce",
            "garlic powder": "Spices & Oils",
            "Tomato": "Produce",
            "tomato sauce": "Canned & Sauces",
            "Hotdog buns": "Bakery",
            "Hotdogs": "Meat & Seafood",
            "eggplant": "Produce",
            "Eggs": "Dairy & Eggs",
            "ice cream": "Frozen",
            "bread flour": "Pasta, Rice & Baking",
            "pickled jalapeños": "Canned & Sauces",
            "pep": "Other",
        }.items():
            self.assertEqual(aisle_for(name), aisle, name)
            self.assertIn(aisle, AISLES)
