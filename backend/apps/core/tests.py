from rest_framework.test import APITestCase


class NoDemoModeTests(APITestCase):
    def test_demo_login_does_not_exist(self):
        self.assertEqual(self.client.post("/api/auth/demo-login/").status_code, 404)
