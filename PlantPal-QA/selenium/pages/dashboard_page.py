from selenium.webdriver.common.by import By
from pages.base_page import BasePage
from config.settings import BASE_URL


class DashboardPage(BasePage):
    TOTAL_PLANTS_CARD = (By.XPATH, "//*[contains(text(), 'Total Plants')]")
    ADD_PLANT_BTN = (By.XPATH, "//button[contains(., 'Add Plant') or contains(., 'New Plant')]")
    LOGOUT_BTN = (By.XPATH, "//button[contains(., 'Logout') or contains(., 'Sign Out')]")
    SIDEBAR_NAV = (By.CSS_SELECTOR, "aside, nav")

    def open_dashboard(self) -> None:
        self.open(f"{BASE_URL}/dashboard")

    def has_total_plants_card(self) -> bool:
        return self.is_visible(self.TOTAL_PLANTS_CARD)

    def click_add_plant(self) -> None:
        self.click(self.ADD_PLANT_BTN)

    def logout(self) -> None:
        self.click(self.LOGOUT_BTN)
