import os
import sys
import pytest
from selenium import webdriver
from selenium.webdriver.chrome.options import Options

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from config.settings import BROWSER, HEADLESS, SCREENSHOT_DIR


@pytest.fixture(scope="function")
def driver(request):
    if BROWSER != "chrome":
        raise ValueError(f"Unsupported browser: {BROWSER}")
    options = Options()
    if HEADLESS:
        options.add_argument("--headless=new")
    options.add_argument("--no-sandbox")
    options.add_argument("--disable-dev-shm-usage")
    options.add_argument("--window-size=1440,900")
    drv = webdriver.Chrome(options=options)
    yield drv
    if hasattr(request.node, "rep_call") and request.node.rep_call.failed:
        os.makedirs(SCREENSHOT_DIR, exist_ok=True)
        safe_name = request.node.name.replace("/", "_").replace(":", "_")
        drv.save_screenshot(os.path.join(SCREENSHOT_DIR, f"{safe_name}.png"))
    drv.quit()


@pytest.hookimpl(hookwrapper=True, tryfirst=True)
def pytest_runtest_makereport(item, call):
    outcome = yield
    rep = outcome.get_result()
    setattr(item, f"rep_{rep.when}", rep)
