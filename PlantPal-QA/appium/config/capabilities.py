import os
from dotenv import load_dotenv

load_dotenv()

APPIUM_SERVER_URL = os.getenv("APPIUM_SERVER_URL", "http://127.0.0.1:4723")
ANDROID_DEVICE_NAME = os.getenv("ANDROID_DEVICE_NAME", "emulator-5554")
APP_PACKAGE = os.getenv("PLANTPAL_APP_PACKAGE", "com.plantpal.app")
APP_ACTIVITY = os.getenv("PLANTPAL_APP_ACTIVITY", ".MainActivity")
APP_PATH = os.getenv("PLANTPAL_APK_PATH", "")
SCREENSHOT_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "..", "reports", "appium", "screenshots")
LOG_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "..", "reports", "appium", "logs")


def get_desired_capabilities() -> dict:
    caps = {
        "platformName": "Android",
        "appium:automationName": "UiAutomator2",
        "appium:deviceName": ANDROID_DEVICE_NAME,
        "appium:appPackage": APP_PACKAGE,
        "appium:appActivity": APP_ACTIVITY,
        "appium:autoGrantPermissions": False,
        "appium:noReset": False,
    }
    if APP_PATH:
        caps["appium:app"] = APP_PATH
    return caps
