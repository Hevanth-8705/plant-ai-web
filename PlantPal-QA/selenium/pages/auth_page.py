from selenium.webdriver.common.by import By
from pages.base_page import BasePage
from config.settings import BASE_URL


class AuthPage(BasePage):
    EMAIL_INPUT = (By.CSS_SELECTOR, "input[type='email']")
    PASSWORD_INPUT = (By.CSS_SELECTOR, "input[type='password']")
    NAME_INPUT = (By.CSS_SELECTOR, "input[name='name'], input[placeholder*='Name' i]")
    SUBMIT_BTN = (By.CSS_SELECTOR, "button[type='submit']")
    ERROR_ALERT = (By.CSS_SELECTOR, "[role='alert'], .text-red-500, .text-rose-500")

    def open_login(self) -> None:
        self.open(f"{BASE_URL}/login")

    def open_register(self) -> None:
        self.open(f"{BASE_URL}/register")

    def login(self, email: str, password: str) -> None:
        self.type_text(self.EMAIL_INPUT, email)
        self.type_text(self.PASSWORD_INPUT, password)
        self.click(self.SUBMIT_BTN)

    def register(self, name: str, email: str, password: str) -> None:
        if self.is_visible(self.NAME_INPUT, timeout=3):
            self.type_text(self.NAME_INPUT, name)
        self.type_text(self.EMAIL_INPUT, email)
        self.type_text(self.PASSWORD_INPUT, password)
        self.click(self.SUBMIT_BTN)
