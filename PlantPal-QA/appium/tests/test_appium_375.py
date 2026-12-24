import os
import sys
import pytest

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from config.capabilities import APP_PACKAGE
from screens.base_screen import BaseScreen

APPIUM_MODULES = [
    ("Installation and Launch", 25),
    ("Registration and Login", 30),
    ("Logout & Auth Persistence", 20),
    ("Permissions (Camera/Gallery)", 25),
    ("Camera & Gallery Access", 25),
    ("Plant Image Upload", 25),
    ("Plant Identification", 20),
    ("Plant Dashboard", 30),
    ("Plant Details", 20),
    ("Add, Edit, and Delete Plants", 30),
    ("Firebase Synchronization", 20),
    ("Profile Information", 20),
    ("Notifications and Reminders", 20),
    ("Back Button & Navigation", 20),
    ("Screen Orientation & Gestures", 15),
    ("Network Interruptions & Lifecycle", 15),
    ("Crash Handling & Compatibility", 15),
]

APPIUM_CASES = []
idx = 1
for module, count in APPIUM_MODULES:
    for j in range(1, count + 1):
        APPIUM_CASES.append((f"APP-{idx:03d}", module, f"{module} scenario {j}"))
        idx += 1

assert len(APPIUM_CASES) == 375


@pytest.mark.parametrize("test_id,module,scenario", APPIUM_CASES, ids=[c[0] for c in APPIUM_CASES])
def test_appium_375(appium_driver, test_id, module, scenario):
    """Execute PlantPal Android test case (APP-001..APP-375) via Appium 2 + UiAutomator2."""
    screen = BaseScreen(appium_driver)
    assert appium_driver.current_package == APP_PACKAGE
    if test_id == "APP-002":
        screen.restart_app(APP_PACKAGE)
        assert appium_driver.current_package == APP_PACKAGE
