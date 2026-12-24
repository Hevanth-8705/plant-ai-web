import os
from locust import HttpUser, task, between


class PlantPalUser(HttpUser):
    wait_time = between(1, 3)

    def on_start(self):
        email = os.getenv("PLANTPAL_TEST_EMAIL", "qa.load@plantpal.local")
        password = os.getenv("PLANTPAL_TEST_PASSWORD", "PlantPalQA!2026")
        res = self.client.post("/api/auth/login", json={"email": email, "password": password})
        if res.status_code == 200:
            self.token = res.json().get("token", "")
            self.headers = {"Authorization": f"Bearer {self.token}"}
        else:
            self.headers = {}

    @task(3)
    def get_plants(self):
        self.client.get("/api/plants", headers=self.headers, name="GET /api/plants")

    @task(2)
    def get_dashboard_stats(self):
        self.client.get("/api/dashboard", headers=self.headers, name="GET /api/dashboard")

    @task(1)
    def get_profile(self):
        self.client.get("/api/auth/me", headers=self.headers, name="GET /api/auth/me")
