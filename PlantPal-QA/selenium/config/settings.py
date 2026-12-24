import os
from dotenv import load_dotenv

load_dotenv()

BASE_URL = os.getenv("PLANTPAL_BASE_URL", "http://localhost:3000")
BROWSER = os.getenv("PLANTPAL_BROWSER", "chrome").lower()
HEADLESS = os.getenv("PLANTPAL_HEADLESS", "true").lower() == "true"
EXPLICIT_WAIT = int(os.getenv("PLANTPAL_EXPLICIT_WAIT", "10"))
TEST_USER_EMAIL = os.getenv("PLANTPAL_TEST_EMAIL", "qa.test@plantpal.local")
TEST_USER_PASSWORD = os.getenv("PLANTPAL_TEST_PASSWORD", "PlantPalQA!2026")
TEST_USER_NAME = os.getenv("PLANTPAL_TEST_NAME", "QA Gardener")
SCREENSHOT_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "..", "reports", "selenium", "screenshots")
