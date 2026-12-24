from appium.webdriver.common.appiumby import AppiumBy
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC


class BaseScreen:
    def __init__(self, driver, timeout: int = 10):
        self.driver = driver
        self.wait = WebDriverWait(driver, timeout)

    def find_by_accessibility_id(self, acc_id: str):
        return self.wait.until(EC.visibility_of_element_located((AppiumBy.ACCESSIBILITY_ID, acc_id)))

    def tap_accessibility_id(self, acc_id: str) -> None:
        self.wait.until(EC.element_to_be_clickable((AppiumBy.ACCESSIBILITY_ID, acc_id))).click()

    def restart_app(self, app_package: str) -> None:
        self.driver.terminate_app(app_package)
        self.driver.activate_app(app_package)
