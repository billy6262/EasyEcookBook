from unittest.mock import patch

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from apps.homeassistant.models import HomeAssistantLink, Revision
from apps.planner.models import PlannedMeal, ShoppingItem
from apps.recipes.models import Ingredient, Recipe, RecipeIngredient

User = get_user_model()


class HomeAssistantTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="cook@example.com", password="test-password")
        self.link, self.key = HomeAssistantLink.create_with_key(self.user)
        self.use_key(self.key)
        recipe = Recipe.objects.create(title="Tart", servings=4, created_by=self.user)
        for name, quantity, unit in (("Butter", 2, "sticks"), ("Lemons", 3, "")):
            RecipeIngredient.objects.create(
                recipe=recipe,
                ingredient=Ingredient.objects.create(name=name),
                quantity=quantity,
                unit=unit,
            )
        self.meal = PlannedMeal.objects.create(name="Sunday", created_by=self.user)
        browser = self.browser()
        browser.post(f"/api/planner/meals/{self.meal.pk}/add-recipe/", {"recipe_id": recipe.pk})

    def use_key(self, key):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {key}")

    def browser(self):
        client = self.client_class()
        client.force_authenticate(self.user)
        return client

    def post(self, path, data=None):
        return self.client.post(f"/api/ha/{path}/", data or {}, format="json")

    def start_shopping(self):
        return self.post(f"meals/{self.meal.pk}/status", {"status": "shopping"}).data["shopping"]

    def test_only_a_valid_key_works_and_only_here(self):
        self.assertNotIn(self.key, str(HomeAssistantLink.objects.values().first()))
        self.assertEqual(self.client.get("/api/planner/meals/").status_code, 401)
        self.assertEqual(self.client.get("/api/ha/state/").status_code, 200)
        self.use_key("wrong")
        self.assertEqual(self.client.get("/api/ha/state/").status_code, 401)
        self.client.credentials()
        self.assertEqual(self.client.get("/api/ha/state/").status_code, 401)
        self.link.delete()
        self.use_key(self.key)
        self.assertEqual(self.client.get("/api/ha/state/").status_code, 401)

    def test_list_merges_items_in_aisle_order(self):
        self.browser().post(
            "/api/planner/shopping/", {"ingredient_name": "butter", "quantity": 3, "unit": "tbsp"}
        )
        items = self.start_shopping()
        self.assertEqual([i["name"] for i in items], ["Lemons", "Butter"])
        self.assertEqual(items[0]["amount"], "3")
        self.assertEqual(set(items[1]["amount"].split(" + ")), {"2 sticks", "3 tbsp"})
        self.assertEqual((len(items[1]["ids"]), items[1]["meals"]), (2, ["Sunday"]))

    def test_ticking_and_clearing_everything_makes_the_meal_ready(self):
        lemons, butter = self.start_shopping()
        self.post("items/check", {"ids": lemons["ids"], "checked": True})
        state = self.post("items/remove", {"ids": lemons["ids"]}).data
        self.assertEqual([i["name"] for i in state["shopping"]], ["Butter"])
        self.assertEqual(state["meals"][0]["status"], "shopping")
        self.post("items/check", {"ids": butter["ids"], "checked": True})
        state = self.post("items/remove", {"ids": butter["ids"]}).data
        self.assertEqual((state["shopping"], state["meals"][0]["status"]), ([], "shopped"))
        self.assertEqual(self.meal.shopping_items.count(), 2)

    def test_removing_an_unticked_item_deletes_it(self):
        lemons, _ = self.start_shopping()
        self.post("items/remove", {"ids": lemons["ids"]})
        self.assertEqual(self.meal.shopping_items.get().ingredient_name, "Butter")

    def test_cannot_touch_other_users(self):
        other = User.objects.create_user(email="other@example.com", password="test-password")
        meal = PlannedMeal.objects.create(status="shopping", created_by=other)
        item = ShoppingItem.objects.create(user=other, planned_meal=meal, ingredient_name="Milk")
        self.post("items/check", {"ids": [item.pk], "checked": True})
        self.post("items/remove", {"ids": [item.pk]})
        item.refresh_from_db()
        self.assertFalse(item.is_checked or item.is_cleared)
        self.assertEqual(
            self.post(f"meals/{meal.pk}/status", {"status": "cooked"}).status_code, 404
        )
        self.assertEqual(self.client.get("/api/ha/state/").data["shopping"], [])

    def test_plan_template_and_cook(self):
        template = PlannedMeal.objects.create(
            name="Tacos", is_template=True, created_by=self.user
        )
        state = self.post(f"templates/{template.pk}/plan", {"date": "2027-01-02"}).data
        tacos = next(m for m in state["meals"] if m["name"] == "Tacos")
        self.assertEqual(str(tacos["date"]), "2027-01-02")
        self.assertEqual(
            self.post(f"meals/{template.pk}/status", {"status": "cooked"}).status_code, 404
        )
        self.post(f"meals/{self.meal.pk}/status", {"status": "cooked"})
        self.assertEqual(self.meal.cooking_logs.count(), 1)

    @patch("apps.homeassistant.notify._call")
    def test_changes_are_announced(self, call):
        self.assertEqual(self.post("webhook", {"url": "http://example.com/x"}).status_code, 400)
        self.assertEqual(self.post("webhook", {"url": "http://8.8.8.8/x"}).status_code, 400)
        url = "http://192.168.1.5/api/webhook/test"
        self.assertEqual(self.post("webhook", {"url": url}).status_code, 204)
        call.assert_not_called()

        browser = self.browser()
        before = browser.get("/api/changes/").data["revision"]
        browser.get("/api/planner/meals/")
        browser.post("/api/planner/shopping/", {})
        self.assertEqual(browser.get("/api/changes/").data["revision"], before)
        browser.post("/api/planner/shopping/", {"ingredient_name": "Milk"})
        self.assertEqual(browser.get("/api/changes/").data["revision"], before + 1)
        call.assert_called_once_with(url)

    def test_meal_date_and_items_left(self):
        lemons, _ = self.start_shopping()
        self.post("items/check", {"ids": lemons["ids"], "checked": True})
        meal = self.post(f"meals/{self.meal.pk}/date", {"date": "2027-01-02"}).data["meals"][0]
        self.assertEqual((str(meal["date"]), meal["items"], meal["items_left"]), ("2027-01-02", 2, 1))
        self.assertIsNone(self.post(f"meals/{self.meal.pk}/date").data["meals"][0]["date"])

    def test_last_backup(self):
        with self.settings(BACKUP_STATUS_FILE="/nowhere"):
            self.assertIsNone(self.client.get("/api/ha/state/").data["last_backup"])
        with self.settings(BACKUP_STATUS_FILE=__file__):
            self.assertIsNotNone(self.client.get("/api/ha/state/").data["last_backup"])
