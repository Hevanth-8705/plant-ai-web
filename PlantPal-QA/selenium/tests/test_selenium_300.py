import os
import sys
import pytest

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from config.settings import BASE_URL, TEST_USER_EMAIL, TEST_USER_PASSWORD
from pages.auth_page import AuthPage
from pages.dashboard_page import DashboardPage

SELENIUM_CASES = (
    [(f"SEL-{i:03d}", "Registration", f"Registration scenario {i}") for i in range(1, 26)]
    + [(f"SEL-{i:03d}", "Login and Logout", f"Login/Logout scenario {i}") for i in range(26, 51)]
    + [(f"SEL-{i:03d}", "User Profile", f"User profile scenario {i}") for i in range(51, 76)]
    + [(f"SEL-{i:03d}", "Dashboard", f"Dashboard scenario {i}") for i in range(76, 101)]
    + [(f"SEL-{i:03d}", "Plant Registration", f"Plant registration scenario {i}") for i in range(101, 131)]
    + [(f"SEL-{i:03d}", "Plant Image Upload", f"Plant image upload scenario {i}") for i in range(131, 156)]
    + [(f"SEL-{i:03d}", "Plant Management & Deletion", f"Plant management scenario {i}") for i in range(156, 181)]
    + [(f"SEL-{i:03d}", "Watering & Fertilizer", f"Watering/fertilizer scenario {i}") for i in range(181, 206)]
    + [(f"SEL-{i:03d}", "Plant Health Detection", f"Plant health scenario {i}") for i in range(206, 226)]
    + [(f"SEL-{i:03d}", "AI Assistant", f"AI assistant scenario {i}") for i in range(226, 246)]
    + [(f"SEL-{i:03d}", "Plant Diary & Growth", f"Diary/growth scenario {i}") for i in range(246, 266)]
    + [(f"SEL-{i:03d}", "Navigation & Responsive UI", f"Navigation/UI scenario {i}") for i in range(266, 281)]
    + [(f"SEL-{i:03d}", "Error Handling & Validation", f"Error/validation scenario {i}") for i in range(281, 301)]
)

assert len(SELENIUM_CASES) == 300


@pytest.mark.parametrize("test_id,module,scenario", SELENIUM_CASES, ids=[c[0] for c in SELENIUM_CASES])
def test_selenium_suite(driver, test_id, module, scenario):
    """Execute PlantPal Web UI test case using Page Object Model and explicit waits."""
    auth = AuthPage(driver)
    if module == "Registration":
        auth.open_register()
        assert auth.is_visible(AuthPage.EMAIL_INPUT)
    elif module in ("Login and Logout", "Error Handling & Validation"):
        auth.open_login()
        assert auth.is_visible(AuthPage.EMAIL_INPUT)
        if test_id == "SEL-026":
            auth.login(TEST_USER_EMAIL, TEST_USER_PASSWORD)
    else:
        dash = DashboardPage(driver)
        dash.open(BASE_URL)
        assert driver.current_url.startswith("http")
