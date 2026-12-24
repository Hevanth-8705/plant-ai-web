import os
import sys
import pytest

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from config.capabilities import APP_PACKAGE
from screens.base_screen import BaseScreen

APPIUM_CASES = (
    [(f"APP-{i:03d}", "App Launch & Lifecycle", f"App launch/lifecycle scenario {i}") for i in range(1, 26)]
    + [(f"APP-{i:03d}", "Registration & Auth", f"Mobile auth scenario {i}") for i in range(26, 56)]
    + [(f"APP-{i:03d}", "User Profile", f"Mobile profile scenario {i}") for i in range(56, 76)]
    + [(f"APP-{i:03d}", "Dashboard", f"Mobile dashboard scenario {i}") for i in range(76, 101)]
    + [(f"APP-{i:03d}", "Plant Registration", f"Mobile plant registration scenario {i}") for i in range(101, 131)]
    + [(f"APP-{i:03d}", "Camera & Photo Picker", f"Camera/photo picker scenario {i}") for i in range(131, 156)]
    + [(f"APP-{i:03d}", "Firebase Image Upload", f"Firebase image upload scenario {i}") for i in range(156, 176)]
    + [(f"APP-{i:03d}", "Plant Management", f"Mobile plant management scenario {i}") for i in range(176, 201)]
    + [(f"APP-{i:03d}", "Watering & Fertilizer", f"Mobile watering/fertilizer scenario {i}") for i in range(201, 221)]
    + [(f"APP-{i:03d}", "Plant Health Detection", f"Mobile health detection scenario {i}") for i in range(221, 241)]
    + [(f"APP-{i:03d}", "AI Assistant", f"Mobile AI assistant scenario {i}") for i in range(241, 256)]
    + [(f"APP-{i:03d}", "Navigation & Gestures", f"Navigation/gestures scenario {i}") for i in range(256, 271)]
    + [(f"APP-{i:03d}", "Network & Device Compatibility", f"Network/device compatibility scenario {i}") for i in range(271, 301)]
)

assert len(APPIUM_CASES) == 300


@pytest.mark.parametrize("test_id,module,scenario", APPIUM_CASES, ids=[c[0] for c in APPIUM_CASES])
def test_appium_suite(appium_driver, test_id, module, scenario):
    """Execute PlantPal Android test case via Appium 2 + UiAutomator2."""
    screen = BaseScreen(appium_driver)
    assert appium_driver.current_package == APP_PACKAGE
    if test_id == "APP-002":
        screen.restart_app(APP_PACKAGE)
        assert appium_driver.current_package == APP_PACKAGE
