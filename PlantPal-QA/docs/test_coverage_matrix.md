# PlantPal QA Automation — Test Coverage Matrix (1,500 Test Cases)

## Overview
- **Web Repository**: `https://github.com/Hevanth-8705/plant-ai-web`
- **Android Repository**: `https://github.com/Hevanth-8705/plant-ai-app`
- **Total Test Cases**: **1,500** (300 per category)

## Category Distribution

| Category | ID Range | Count | Framework |
|---|---|---|---|
| Selenium Web UI | `SEL-001` – `SEL-300` | 300 | Selenium WebDriver + Pytest + POM |
| Appium Android | `APP-001` – `APP-300` | 300 | Appium 2 + UiAutomator2 + Pytest |
| Unit Testing | `UNIT-001` – `UNIT-300` | 300 | Vitest (Web) + JUnit/MockK (Android) |
| Load & Performance | `LOAD-001` – `LOAD-300` | 300 | Locust + k6 |
| Security & Vulnerability | `SEC-001` – `SEC-300` | 300 | Pytest Security + OWASP ZAP + Rules Audit |
| **TOTAL** | **`SEL/APP/UNIT/LOAD/SEC`** | **1,500** | **Multi-framework** |

## Special PlantPal Regression Suite (15 Core Requirements)
1. User logs in without plants → `Total Plants = 0` (`SEL-076`, `APP-076`, `UNIT-151`)
2. No automatic plant images (`SEL-106`, `UNIT-121`)
3. Unsaved plant must not appear (`SEL-107`, `UNIT-091`)
4. Plant without successfully uploaded photo must not appear (`SEL-131`, `UNIT-122`)
5. Successfully uploaded plant photo → plant appears (`SEL-132`, `APP-166`)
6. Failed image upload → no successful registration (`SEL-133`, `UNIT-123`)
7. Existing user profile loads correctly (`SEL-051`, `APP-056`)
8. User name and details persist in Firestore (`SEL-052`, `UNIT-036`)
9. Android and web use the same authenticated user's data (`APP-026`, `SEC-036`)
10. User A cannot access User B's plants (`SEC-037`, `UNIT-281`)
11. Deleted plants disappear from the dashboard (`SEL-161`, `APP-191`)
12. Refresh and restart restore actual saved data (`SEL-077`, `APP-002`)
13. Logout clears previous account information (`SEL-026`, `APP-027`)
14. Temporary Firebase failure does not create fake data (`SEL-281`, `UNIT-241`)
15. Existing Firebase records are preserved (`UNIT-282`, `SEC-071`)
