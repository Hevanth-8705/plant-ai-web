# PlantPal QA Automation Framework (1,500 Test Cases)

Comprehensive, executable QA automation suite for **PlantPal** (`plant-ai-web` & `plant-ai-app`) covering 5 categories with exactly 300 unique test cases each (**1,500 total**).

## Structure
- `selenium/` — 300 Web UI tests (`SEL-001`–`SEL-300`), Pytest + Selenium WebDriver + POM
- `appium/` — 300 Android tests (`APP-001`–`APP-300`), Pytest + Appium 2 + UiAutomator2
- `unit/` — 300 Unit tests (`UNIT-001`–`UNIT-300`), Vitest (Web) + JUnit/MockK (Android)
- `performance/` — 300 Load scenarios (`LOAD-001`–`LOAD-300`), Locust + k6
- `security/` — 300 Security checks (`SEC-001`–`SEC-300`), Pytest + OWASP ZAP
- `excel/` — `PlantPal_Complete_QA_Test_Suite.xlsx` generator (9 sheets, frozen headers, filters)
- `docs/` — Test coverage matrix and traceability

## Quick Start
```bash
# Run 300 Web Unit tests
npx vitest run --config PlantPal-QA/unit/web/vitest.config.ts

# Generate Excel Master Report
python PlantPal-QA/excel/generate_excel_report.py

# Run Selenium suite (requires Chrome & running app)
pytest PlantPal-QA/selenium/tests --html=PlantPal-QA/reports/selenium/report.html --junitxml=PlantPal-QA/reports/selenium/junit.xml
```
