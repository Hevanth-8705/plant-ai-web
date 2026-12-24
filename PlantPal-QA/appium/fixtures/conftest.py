import os
import sys
import pytest
from appium import webdriver
from appium.options.android import UiAutomator2Options

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from config.capabilities import APPIUM_SERVER_URL, get_desired_capabilities, SCREENSHOT_DIR, LOG_DIR


@pytest.fixture(scope="function")
def appium_driver(request):
    options = UiAutomator2Options().load_capabilities(get_desired_capabilities())
    drv = webdriver.Remote(APPIUM_SERVER_URL, options=options)
    yield drv
    if hasattr(request.node, "rep_call") and request.node.rep_call.failed:
        os.makedirs(SCREENSHOT_DIR, exist_ok=True)
        os.makedirs(LOG_DIR, exist_ok=True)
        safe = request.node.name.replace("/", "_").replace(":", "_")
        drv.save_screenshot(os.path.join(SCREENSHOT_DIR, f"{safe}.png"))
        try:
            logs = drv.get_log("logcat")
            with open(os.path.join(LOG_DIR, f"{safe}.log"), "w", encoding="utf-8") as f:
                for entry in logs:
                    f.write(f"{entry.get('timestamp')} {entry.get('message')}\n")
        except Exception:
            pass
    drv.quit()


@pytest.hookimpl(hookwrapper=True, tryfirst=True)
def pytest_runtest_makereport(item, call):
    outcome = yield
    rep = outcome.get_result()
    setattr(item, f"rep_{rep.when}", rep)
