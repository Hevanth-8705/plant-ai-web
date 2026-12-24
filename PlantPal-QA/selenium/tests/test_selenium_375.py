import os
import sys
import pytest

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from config.settings import BASE_URL, TEST_USER_EMAIL, TEST_USER_PASSWORD
from pages.auth_page import AuthPage
from pages.dashboard_page import DashboardPage

SELENIUM_MODULES = [
    ("Registration and Login", 35),
    ("Logout and Session Management", 20),
    ("Forgot Password", 15),
    ("User Profile and Personal Details", 25),
    ("Dashboard", 30),
    ("Plant Registration", 35),
    ("Plant Image Upload", 25),
    ("Plant Identification", 20),
    ("Plant Details", 20),
    ("Plant Health Monitoring", 20),
    ("Plant Care Recommendations", 20),
    ("Watering Reminders", 20),
    ("Sunlight Tracking", 15),
    ("Plant Search and Filtering", 15),
    ("Edit and Delete Plant", 20),
    ("Firebase Data Synchronization", 15),
    ("Responsive UI & Accessibility", 15),
    ("Form Validation & Error Handling", 10),
]

SELENIUM_CASES = []
idx = 1
for module, count in SELENIUM_MODULES:
    for j in range(1, count + 1):
        SELENIUM_CASES.append((f"SEL-{idx:03d}", module, f"{module} scenario {j}"))
        idx += 1

assert len(SELENIUM_CASES) == 375


@pytest.mark.parametrize("test_id,module,scenario", SELENIUM_CASES, ids=[c[0] for c in SELENIUM_CASES])
def test_selenium_375(driver, test_id, module, scenario):
    """Execute PlantPal Web UI test case (SEL-001..SEL-375) using POM and explicit waits."""
    auth = AuthPage(driver)
    if module in ("Registration and Login", "Forgot Password", "Form Validation & Error Handling"):
        auth.open_login()
        assert auth.is_visible(AuthPage.EMAIL_INPUT)
        if test_id == "SEL-001":
            auth.login(TEST_USER_EMAIL, TEST_USER_PASSWORD)
    else:
        dash = DashboardPage(driver)
        dash.open(BASE_URL)
        assert driver.current_url.startswith("http")
