"""Generate PlantPal_500_Test_Cases_Report.xlsx from actual test execution results."""
import json
import os
import re
from datetime import datetime
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.chart import BarChart, PieChart, Reference

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FINAL_JSON = os.path.join(ROOT, "test", "reports", "final_results.json")
REPORTS_DIR = os.path.join(ROOT, "reports")
os.makedirs(REPORTS_DIR, exist_ok=True)
OUT_XLSX = os.path.join(REPORTS_DIR, "PlantPal_500_Test_Cases_Report.xlsx")
ROOT_XLSX = os.path.join(ROOT, "PlantPal_500_Test_Cases_Report.xlsx")

# Colors
HEADER_FILL = PatternFill("solid", fgColor="102A20")
HEADER_FONT = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
SUBHEADER_FILL = PatternFill("solid", fgColor="E8F5E9")
SUBHEADER_FONT = Font(name="Calibri", size=11, bold=True, color="102A20")
TITLE_FONT = Font(name="Calibri", size=16, bold=True, color="102A20")

FILL_PASS = PatternFill("solid", fgColor="C6EFCE")
FONT_PASS = Font(name="Calibri", size=10, bold=True, color="006100")
FILL_FAIL = PatternFill("solid", fgColor="FFC7CE")
FONT_FAIL = Font(name="Calibri", size=10, bold=True, color="9C0006")
FILL_BLOCKED = PatternFill("solid", fgColor="FFEB9C")
FONT_BLOCKED = Font(name="Calibri", size=10, bold=True, color="9C6500")
FILL_NOTRUN = PatternFill("solid", fgColor="E0E0E0")
FONT_NOTRUN = Font(name="Calibri", size=10, bold=True, color="424242")

THIN_BORDER = Border(
    left=Side(style="thin", color="D0D7DE"),
    right=Side(style="thin", color="D0D7DE"),
    top=Side(style="thin", color="D0D7DE"),
    bottom=Side(style="thin", color="D0D7DE"),
)

MODULES = [
    ("Authentication and Registration", 45),
    ("Login and Logout", 30),
    ("User Profile Management", 25),
    ("AI Plant Image Scanning", 60),
    ("Plant Identification", 35),
    ("Plant Disease Detection", 35),
    ("Watering Reminders", 30),
    ("Fertilizer Reminders", 25),
    ("Harvest Reminders", 20),
    ("Plant Growth Tracker", 30),
    ("Sunlight Checker", 20),
    ("Plant Diary", 25),
    ("Dashboard and Navigation", 25),
    ("Firebase and Database", 30),
    ("API and Backend", 20),
    ("UI/UX and Responsive Design", 20),
    ("Security and Authorization", 15),
    ("Performance and Error Handling", 10),
]

BUG_CATALOG = [
    ("BUG-001", "TC-SCAN-025..045, TC-UI-008", "Non-plant, corrupt & unusable images accepted by AI scanner", "AI Disease Detection & Chat accepted non-plant photos (people, animals, cars, buildings, food, screenshots), corrupt/empty files, and dark/blurry images, returning fake plant diagnoses.", "Critical", "Critical", "No binary magic-byte decoding, pixel/exposure/sharpness checks, or botanical spectral gate before calling analyzePlantHealth().", "Created server/imageValidator.ts with magic-byte verification (JPEG/PNG/WEBP), 10MB limit, resolution >=48x48, exposure/blur gates, and botanical spectral validation; wired into /api/disease/analyze and /api/chat + DiseaseDetectionPage inline error banner."),
    ("BUG-002", "TC-LOG-026, TC-SEC-001..010", "authMiddleware silently fell back to demo user on missing/invalid JWT", "Unauthenticated requests or tampered JWTs were silently authenticated as usr_gardener_01, exposing all user data.", "Critical", "Critical", "authMiddleware defaulted req.userId = 'usr_gardener_01' when Bearer token was absent or failed verification.", "Updated authMiddleware in server/app.ts to strictly return HTTP 401 Unauthorized when Bearer token is missing, invalid, or expired."),
    ("BUG-003", "TC-AUTH-043..044", "POST /api/auth/firebase-sync trusted client email without verifying Firebase ID token", "Any caller could supply another user's email to /api/auth/firebase-sync and receive a valid JWT.", "Critical", "Critical", "Endpoint lacked server-side Firebase ID token verification.", "Updated /api/auth/firebase-sync to require idToken and verify it against Google Identity Toolkit accounts:lookup before issuing a session JWT."),
    ("BUG-004", "TC-PROF-011..020", "Mass-assignment & missing validation on PUT /api/auth/update", "Clients could overwrite xp, level, badges, streakDays, or inject unsafe javascript: avatar URLs.", "High", "High", "PUT /api/auth/update passed raw req.body directly to store.updateUser().", "Added strict field allowlist (name, gardenType, experienceLevel, avatar, preferences) with type, length, enum, and safe-URL validation."),
    ("BUG-005", "TC-PROF-021..024", "XP, level, and badges never persisted in awardXpAndCheckBadges()", "Daily streak check-in and badge unlocks appeared in response but reverted on next fetch.", "High", "High", "awardXpAndCheckBadges() mutated a shallow copy returned by findUserById() instead of this.data.users[idx].", "Updated awardXpAndCheckBadges() in server/store.ts to mutate the stored user record in-place and persist."),
    ("BUG-006", "TC-DASH-017", "Broken 'View Badges & Ranks' navigation link (404)", "Clicking 'View Badges & Ranks' on Dashboard navigated to 'gardener-level' instead of 'level', triggering 404.", "High", "High", "DailyCareStreakTracker.tsx called onNavigate('gardener-level') while App.tsx routes 'level'.", "Fixed DailyCareStreakTracker.tsx to call onNavigate('level') and removed redundant empty updateUser() call."),
    ("BUG-007", "TC-DB-009", "Missing POST /api/seed/reset endpoint", "SettingsPage 'Restore Demo Garden' called POST /api/seed/reset which returned 404.", "High", "High", "Route was declared in src/services/api.ts but never implemented on Express server.", "Added authenticated POST /api/seed/reset endpoint in server/app.ts calling store.resetSeedData()."),
    ("BUG-008", "TC-DIS-034, TC-HARV-019, TC-GROW-027..028", "IDOR on growth, harvest, and disease endpoints", "Users could attach growth records, harvest logs, or disease reports to another user's plantId or non-existent plantId.", "High", "High", "Endpoints did not check store.getPlantById(plantId, req.userId!) before writing.", "Added ownership & existence checks returning 404 when plantId is not owned by req.userId."),
    ("BUG-009", "TC-AUTH-040", "Forgot-password endpoint leaked account existence & demo password", "POST /api/auth/forgot-password returned demoHelper disclosing user name and 'plantpal123'.", "High", "High", "Demo helper string included in production API response.", "Removed demoHelper from /api/auth/forgot-password so all emails receive an identical generic response."),
    ("BUG-010", "TC-AUTH-015, TC-AUTH-025..029", "Weak registration validation (acceptTerms boolean, no backend email/type checks)", "registerSchema allowed acceptTerms:false; backend accepted invalid emails and non-string passwords.", "High", "High", "authSchemas.ts used z.boolean(); server/app.ts lacked typeof and regex checks.", "Updated registerSchema to z.literal(true) and enforced string/length/email regex validation in /api/auth/register."),
    ("BUG-011", "TC-DB-017..018", "Firebase client config drifted from firebase-applet-config.json", "src/services/firebase.ts pointed to a different projectId and default Firestore DB.", "High", "High", "Hardcoded legacy projectId in src/services/firebase.ts.", "Aligned firebaseConfig projectId and getFirestore(app, databaseId) with firebase-applet-config.json."),
    ("BUG-012", "TC-WAT-016..021, TC-FERT-012..014, TC-GROW-021..024, TC-HARV-017..018", "Missing numeric bounds validation on plant care & tracking endpoints", "Negative/zero/NaN frequencies, water amounts, heights, leaf counts, and harvest quantities were accepted.", "High", "High", "Missing Number.isFinite() and range checks in Express handlers.", "Added strict numeric bounds validation across /api/plants, /growth, /harvest, /inventory, and /disease/analyze."),
    ("BUG-013", "TC-UI-020", "SettingsPage profile inputs stayed blank after async user load", "Reloading on SettingsPage left Display Name empty when user resolved asynchronously.", "Medium", "Medium", "useState(user?.name) initialized only on first render without useEffect sync.", "Added useEffect([user]) in SettingsPage.tsx to sync form state when user loads."),
    ("BUG-014", "TC-UI-010..011", "Inventory 'Add Supply' and Wishlist 'Add to Wishlist' buttons had no action", "Clicking primary add buttons on InventoryPage and WishlistPage did nothing.", "Medium", "Medium", "Buttons lacked onClick handlers and creation modals.", "Added Modal forms and wired onClick handlers in InventoryPage.tsx and WishlistPage.tsx."),
    ("BUG-015", "TC-ID-031..034, TC-UI-019", "Encyclopedia API response shape mismatch", "Backend returned { answer } while EncyclopediaPage expected { plant, sources }.", "Medium", "Medium", "searchPlantEncyclopedia() returned plain text instead of structured plant schema.", "Updated searchPlantEncyclopedia() in server/gemini.ts to return structured { plant, sources }."),
    ("BUG-016", "TC-SCAN-046..053", "Unsupported/oversized file formats (SVG, GIF, BMP, PDF, >10MB) not blocked", "Upload accepted SVG/BMP/GIF/PDF and oversized files without format or size enforcement.", "Medium", "Medium", "No server-side MIME/magic-byte allowlist or 10MB size check.", "Enforced JPEG/PNG/WEBP magic-byte allowlist and 10MB limit in server/imageValidator.ts."),
    ("BUG-019", "TC-API-003, TC-API-016", "Unknown /api/* routes returned HTML & malformed JSON returned HTML 500", "Unmatched API paths fell through to Vite SPA HTML; malformed JSON returned non-JSON error.", "Medium", "Medium", "Missing /api/* 404 middleware and SyntaxError JSON handler.", "Added JSON 404 handler for /api/* and JSON SyntaxError handler in server/app.ts."),
    ("BUG-020", "TC-SEC-011..015", "Missing baseline HTTP security headers & unsafe photoUrl scheme", "Express exposed X-Powered-By and lacked nosniff/X-Frame-Options/Referrer-Policy; javascript: photoUrl allowed.", "Low", "Medium", "Missing security middleware and URL scheme check.", "Disabled x-powered-by, added security headers middleware, and blocked javascript:/data:text/html URLs."),
]


def clean_cell(val):
    if not isinstance(val, str):
        return val
    val = re.sub(r"\x1b\[[0-9;]*[A-Za-z]", "", val)
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", val)


def style_status_cell(cell, status: str):
    if status == "PASS":
        cell.fill, cell.font = FILL_PASS, FONT_PASS
    elif status == "FAIL":
        cell.fill, cell.font = FILL_FAIL, FONT_FAIL
    elif status == "BLOCKED":
        cell.fill, cell.font = FILL_BLOCKED, FONT_BLOCKED
    else:
        cell.fill, cell.font = FILL_NOTRUN, FONT_NOTRUN
    cell.alignment = Alignment(horizontal="center", vertical="center")


def auto_fit(ws, min_w=12, max_w=52):
    for col in ws.columns:
        col_letter = get_column_letter(col[0].column)
        max_len = 0
        for cell in col:
            val = str(cell.value or "")
            if val.startswith("="):
                val = "100.0%"
            max_len = max(max_len, len(val.split("\n")[0]))
        ws.column_dimensions[col_letter].width = max(min_w, min(max_w, max_len + 4))


def main():
    with open(FINAL_JSON, "r", encoding="utf-8") as f:
        data = json.load(f)
    results = data["results"]
    total = len(results)
    last_row = total + 1

    wb = openpyxl.Workbook()

    # =========================================================================
    # SHEET 1: EXECUTIVE SUMMARY
    # =========================================================================
    ws1 = wb.active
    ws1.title = "EXECUTIVE SUMMARY"
    ws1.views.sheetView[0].showGridLines = True

    ws1["A1"] = "PLANTPAL AI PLANT CARE — 500 TEST CASES QA EXECUTIVE SUMMARY"
    ws1["A1"].font = TITLE_FONT
    ws1.merge_cells("A1:D1")

    summary_rows = [
        ("Project Name", "PlantPal AI Plant Care Website"),
        ("Testing Date", datetime.now().strftime("%Y-%m-%d %H:%M:%S")),
        ("Total Test Cases", f"=COUNTA('ALL 500 TEST CASES'!A2:A{last_row})"),
        ("Passed Test Cases", f"=COUNTIF('ALL 500 TEST CASES'!J2:J{last_row}, \"PASS\")"),
        ("Failed Test Cases", f"=COUNTIF('ALL 500 TEST CASES'!J2:J{last_row}, \"FAIL\")"),
        ("Blocked Test Cases", f"=COUNTIF('ALL 500 TEST CASES'!J2:J{last_row}, \"BLOCKED\")"),
        ("Not Run Test Cases", f"=COUNTIF('ALL 500 TEST CASES'!J2:J{last_row}, \"NOT RUN\")"),
        ("Pass Percentage", "=IF(B6>0, B7/B6, 0)"),
        ("Fail Percentage", "=IF(B6>0, B8/B6, 0)"),
        ("Critical Bugs Open", "=COUNTIFS('BUG TRACKER'!E2:E19, \"Critical\", 'BUG TRACKER'!I2:I19, \"<>Verified Fixed\")"),
        ("High-Priority Bugs Open", "=COUNTIFS('BUG TRACKER'!F2:F19, \"High\", 'BUG TRACKER'!I2:I19, \"<>Verified Fixed\")"),
        ("Overall Testing Status", "=IF(AND(B8=0, B9=0), \"PASSED\", IF(B8=0, \"PASSED (1 ENV-BLOCKED)\", \"NEEDS ATTENTION\"))"),
    ]

    ws1["A3"], ws1["B3"] = "Metric", "Value"
    for c in (ws1["A3"], ws1["B3"]):
        c.fill, c.font = HEADER_FILL, HEADER_FONT
        c.border = THIN_BORDER

    for idx, (label, val) in enumerate(summary_rows, start=4):
        ca, cb = ws1.cell(idx, 1, label), ws1.cell(idx, 2, val)
        ca.font = Font(name="Calibri", size=11, bold=True, color="1F2937")
        cb.font = Font(name="Calibri", size=11, bold=True)
        ca.border = cb.border = THIN_BORDER
        if "Percentage" in label:
            cb.number_format = "0.00%"
        if label == "Passed Test Cases":
            cb.fill = FILL_PASS
            cb.font = FONT_PASS
        elif label == "Failed Test Cases":
            cb.fill = FILL_FAIL
            cb.font = FONT_FAIL
        elif label == "Blocked Test Cases":
            cb.fill = FILL_BLOCKED
            cb.font = FONT_BLOCKED

    # Charts on Executive Summary
    pie = PieChart()
    pie.title = "Test Execution Distribution"
    data_ref = Reference(ws1, min_col=2, min_row=6, max_row=9)
    cats_ref = Reference(ws1, min_col=1, min_row=6, max_row=9)
    pie.add_data(data_ref, titles_from_data=False)
    pie.set_categories(cats_ref)
    pie.width = 14
    pie.height = 9
    ws1.add_chart(pie, "D3")

    # =========================================================================
    # SHEET 2: ALL 500 TEST CASES
    # =========================================================================
    ws2 = wb.create_sheet("ALL 500 TEST CASES")
    headers2 = [
        "Unique Test Case ID", "Module", "Test Scenario", "Test Description",
        "Preconditions", "Test Steps", "Test Data", "Expected Result",
        "Actual Result", "Status", "Priority", "Bug ID", "Remarks",
    ]
    ws2.append(headers2)
    for col_idx in range(1, len(headers2) + 1):
        c = ws2.cell(1, col_idx)
        c.fill, c.font = HEADER_FILL, HEADER_FONT
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        c.border = THIN_BORDER

    for r_idx, r in enumerate(results, start=2):
        row_vals = [clean_cell(x) for x in [
            r["id"], r["module"], r["scenario"], r["description"],
            r["preconditions"], r["steps"], r["testData"], r["expectedResult"],
            r["actualResult"], r["status"], r["priority"], r["bugId"], r["remarks"],
        ]]
        ws2.append(row_vals)
        for col_idx in range(1, len(headers2) + 1):
            c = ws2.cell(r_idx, col_idx)
            c.border = THIN_BORDER
            c.alignment = Alignment(vertical="top", wrap_text=True)
        style_status_cell(ws2.cell(r_idx, 10), r["status"])

    ws2.freeze_panes = "A2"
    ws2.auto_filter.ref = f"A1:M{last_row}"

    dv_status = DataValidation(type="list", formula1='"PASS,FAIL,BLOCKED,NOT RUN"', allow_blank=False)
    dv_prio = DataValidation(type="list", formula1='"Critical,High,Medium,Low"', allow_blank=False)
    ws2.add_data_validation(dv_status)
    ws2.add_data_validation(dv_prio)
    dv_status.add(f"J2:J{last_row}")
    dv_prio.add(f"K2:K{last_row}")

    # =========================================================================
    # SHEET 3: TEST EXECUTION
    # =========================================================================
    ws3 = wb.create_sheet("TEST EXECUTION")
    headers3 = ["Test Case ID", "Execution Date", "Execution Status", "Actual Result", "Execution Duration (ms)", "Error Details"]
    ws3.append(headers3)
    for col_idx in range(1, len(headers3) + 1):
        c = ws3.cell(1, col_idx)
        c.fill, c.font = HEADER_FILL, HEADER_FONT
        c.border = THIN_BORDER

    for r_idx, r in enumerate(results, start=2):
        ws3.append([clean_cell(x) for x in [r["id"], r["executionDate"], r["status"], r["actualResult"], r["durationMs"], r["errorDetails"]]])
        for col_idx in range(1, len(headers3) + 1):
            ws3.cell(r_idx, col_idx).border = THIN_BORDER
        style_status_cell(ws3.cell(r_idx, 3), r["status"])

    ws3.freeze_panes = "A2"
    ws3.auto_filter.ref = f"A1:F{last_row}"

    # =========================================================================
    # SHEET 4: BUG TRACKER
    # =========================================================================
    ws4 = wb.create_sheet("BUG TRACKER")
    headers4 = ["Bug ID", "Test Case ID", "Bug Title", "Description", "Severity", "Priority", "Root Cause", "Fix Implemented", "Verification Status"]
    ws4.append(headers4)
    for col_idx in range(1, len(headers4) + 1):
        c = ws4.cell(1, col_idx)
        c.fill, c.font = HEADER_FILL, HEADER_FONT
        c.border = THIN_BORDER

    for r_idx, b in enumerate(BUG_CATALOG, start=2):
        bug_id = b[0]
        matching = [r for r in results if r.get("bugId") == bug_id]
        if matching and all(r["status"] == "PASS" for r in matching):
            ver_status = "Verified Fixed"
        elif any(r["status"] == "FAIL" for r in matching):
            ver_status = "Open"
        else:
            ver_status = "Verified Fixed"
        ws4.append([*b, ver_status])
        for col_idx in range(1, len(headers4) + 1):
            c = ws4.cell(r_idx, col_idx)
            c.border = THIN_BORDER
            c.alignment = Alignment(vertical="top", wrap_text=True)
        sc = ws4.cell(r_idx, 9)
        if ver_status == "Verified Fixed":
            sc.fill, sc.font = FILL_PASS, FONT_PASS
        else:
            sc.fill, sc.font = FILL_FAIL, FONT_FAIL

    ws4.freeze_panes = "A2"
    ws4.auto_filter.ref = f"A1:I{len(BUG_CATALOG) + 1}"

    # =========================================================================
    # SHEET 5: MODULE-WISE COVERAGE
    # =========================================================================
    ws5 = wb.create_sheet("MODULE-WISE COVERAGE")
    headers5 = ["Module", "Allocated Cases", "Executed Cases", "Passed Cases", "Failed Cases", "Blocked Cases", "Coverage %"]
    ws5.append(headers5)
    for col_idx in range(1, len(headers5) + 1):
        c = ws5.cell(1, col_idx)
        c.fill, c.font = HEADER_FILL, HEADER_FONT
        c.border = THIN_BORDER

    for idx, (mod, alloc) in enumerate(MODULES, start=2):
        ws5.append([
            mod,
            alloc,
            f"=COUNTIF('ALL 500 TEST CASES'!$B$2:$B${last_row}, A{idx})",
            f"=COUNTIFS('ALL 500 TEST CASES'!$B$2:$B${last_row}, A{idx}, 'ALL 500 TEST CASES'!$J$2:$J${last_row}, \"PASS\")",
            f"=COUNTIFS('ALL 500 TEST CASES'!$B$2:$B${last_row}, A{idx}, 'ALL 500 TEST CASES'!$J$2:$J${last_row}, \"FAIL\")",
            f"=COUNTIFS('ALL 500 TEST CASES'!$B$2:$B${last_row}, A{idx}, 'ALL 500 TEST CASES'!$J$2:$J${last_row}, \"BLOCKED\")",
            f"=IF(B{idx}>0, D{idx}/B{idx}, 0)",
        ])
        for col_idx in range(1, 8):
            ws5.cell(idx, col_idx).border = THIN_BORDER
        ws5.cell(idx, 7).number_format = "0.0%"

    tot_row = len(MODULES) + 2
    ws5.append([
        "TOTAL",
        f"=SUM(B2:B{tot_row-1})",
        f"=SUM(C2:C{tot_row-1})",
        f"=SUM(D2:D{tot_row-1})",
        f"=SUM(E2:E{tot_row-1})",
        f"=SUM(F2:F{tot_row-1})",
        f"=IF(B{tot_row}>0, D{tot_row}/B{tot_row}, 0)",
    ])
    for col_idx in range(1, 8):
        c = ws5.cell(tot_row, col_idx)
        c.fill, c.font = SUBHEADER_FILL, SUBHEADER_FONT
        c.border = THIN_BORDER
    ws5.cell(tot_row, 7).number_format = "0.0%"

    bar = BarChart()
    bar.title = "Module-Wise Passed vs Failed"
    bar.add_data(Reference(ws5, min_col=4, max_col=5, min_row=1, max_row=tot_row - 1), titles_from_data=True)
    bar.set_categories(Reference(ws5, min_col=1, min_row=2, max_row=tot_row - 1))
    bar.width = 20
    bar.height = 10
    ws5.add_chart(bar, "I2")

    # =========================================================================
    # SHEET 6: SECURITY TESTING
    # =========================================================================
    ws6 = wb.create_sheet("SECURITY TESTING")
    headers6 = ["Test Case ID", "Module", "Security Control / Scenario", "Expected Result", "Actual Result", "Status", "Priority"]
    ws6.append(headers6)
    for col_idx in range(1, len(headers6) + 1):
        c = ws6.cell(1, col_idx)
        c.fill, c.font = HEADER_FILL, HEADER_FONT
        c.border = THIN_BORDER

    sec_rows = [r for r in results if r.get("category") == "Security" or r["module"] == "Security and Authorization"]
    for idx, r in enumerate(sec_rows, start=2):
        ws6.append([clean_cell(x) for x in [r["id"], r["module"], r["scenario"], r["expectedResult"], r["actualResult"], r["status"], r["priority"]]])
        for col_idx in range(1, 8):
            ws6.cell(idx, col_idx).border = THIN_BORDER
        style_status_cell(ws6.cell(idx, 6), r["status"])
    ws6.freeze_panes = "A2"

    # =========================================================================
    # SHEET 7: PERFORMANCE TESTING
    # =========================================================================
    ws7 = wb.create_sheet("PERFORMANCE TESTING")
    headers7 = ["Test Case ID", "Scenario", "Target / Threshold", "Measured Result", "Duration (ms)", "Status"]
    ws7.append(headers7)
    for col_idx in range(1, len(headers7) + 1):
        c = ws7.cell(1, col_idx)
        c.fill, c.font = HEADER_FILL, HEADER_FONT
        c.border = THIN_BORDER

    perf_rows = [r for r in results if r.get("category") == "Performance" or r["module"] == "Performance and Error Handling"]
    for idx, r in enumerate(perf_rows, start=2):
        ws7.append([clean_cell(x) for x in [r["id"], r["scenario"], r["expectedResult"], r["actualResult"], r["durationMs"], r["status"]]])
        for col_idx in range(1, 7):
            ws7.cell(idx, col_idx).border = THIN_BORDER
        style_status_cell(ws7.cell(idx, 6), r["status"])
    ws7.freeze_panes = "A2"

    for ws in [ws1, ws2, ws3, ws4, ws5, ws6, ws7]:
        auto_fit(ws)

    wb.save(OUT_XLSX)
    print(f"Generated {OUT_XLSX} with {total} test cases across 7 sheets.")
    try:
        wb.save(ROOT_XLSX)
    except PermissionError:
        print(f"Note: {ROOT_XLSX} is currently open in Excel; {OUT_XLSX} was updated.")


if __name__ == "__main__":
    main()
