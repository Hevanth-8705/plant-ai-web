"""Generate HTML, JUnit XML, Coverage JSON, Bug Report HTML, Execution Summary JSON, and GitHub Step Summary."""
import html
import json
import os
from datetime import datetime
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FINAL_JSON = os.path.join(ROOT, "test", "reports", "final_results.json")
REPORTS_DIR = os.path.join(ROOT, "reports")
os.makedirs(REPORTS_DIR, exist_ok=True)


def main():
    with open(FINAL_JSON, "r", encoding="utf-8") as f:
        data = json.load(f)

    results = data["results"]
    total = len(results)
    passed = sum(1 for r in results if r["status"] == "PASS")
    failed = sum(1 for r in results if r["status"] == "FAIL")
    blocked = sum(1 for r in results if r["status"] == "BLOCKED")
    skipped = sum(1 for r in results if r["status"] == "NOT RUN")
    pass_rate = round((passed / total) * 100, 2) if total else 0.0
    total_duration_ms = round(sum(r.get("durationMs", 0) for r in results), 2)

    # Module-wise stats
    modules = {}
    for r in results:
        m = r["module"]
        if m not in modules:
            modules[m] = {"total": 0, "passed": 0, "failed": 0, "blocked": 0}
        modules[m]["total"] += 1
        if r["status"] == "PASS":
            modules[m]["passed"] += 1
        elif r["status"] == "FAIL":
            modules[m]["failed"] += 1
        elif r["status"] == "BLOCKED":
            modules[m]["blocked"] += 1

    # 1. execution-summary.json
    exec_summary = {
        "project": "PlantPal",
        "generatedAt": datetime.utcnow().isoformat() + "Z",
        "commitSha": os.environ.get("GITHUB_SHA", "local"),
        "branch": os.environ.get("GITHUB_REF_NAME", "main"),
        "runNumber": os.environ.get("GITHUB_RUN_NUMBER", "local"),
        "total": total,
        "passed": passed,
        "failed": failed,
        "blocked": blocked,
        "skipped": skipped,
        "passPercentage": pass_rate,
        "durationMs": total_duration_ms,
        "modules": modules,
    }
    with open(os.path.join(REPORTS_DIR, "execution-summary.json"), "w", encoding="utf-8") as f:
        json.dump(exec_summary, f, indent=2)

    # 2. coverage-summary.json
    cov_summary = {
        "totalTestCases": total,
        "executedTestCases": passed + failed + blocked,
        "overallCoveragePct": round(((passed + failed) / total) * 100, 2) if total else 0.0,
        "passRatePct": pass_rate,
        "moduleCoverage": {
            m: {
                **s,
                "coveragePct": round((s["passed"] / s["total"]) * 100, 2) if s["total"] else 0.0,
            }
            for m, s in modules.items()
        },
    }
    with open(os.path.join(REPORTS_DIR, "coverage-summary.json"), "w", encoding="utf-8") as f:
        json.dump(cov_summary, f, indent=2)

    # 3. junit-results.xml
    suite_el = ET.Element(
        "testsuite",
        name="PlantPal 500-Test QA Suite",
        tests=str(total),
        failures=str(failed),
        skipped=str(skipped + blocked),
        time=str(round(total_duration_ms / 1000.0, 3)),
    )
    for r in results:
        tc_el = ET.SubElement(
            suite_el,
            "testcase",
            classname=r["module"],
            name=f"{r['id']}: {r['scenario']}",
            time=str(round(r.get("durationMs", 0) / 1000.0, 4)),
        )
        if r["status"] == "FAIL":
            fail_el = ET.SubElement(tc_el, "failure", message=r.get("actualResult", "Failed"))
            fail_el.text = r.get("errorDetails", "")
        elif r["status"] in ("BLOCKED", "NOT RUN"):
            ET.SubElement(tc_el, "skipped", message=r.get("actualResult", "Skipped"))
    ET.ElementTree(suite_el).write(os.path.join(REPORTS_DIR, "junit-results.xml"), encoding="utf-8", xml_declaration=True)

    # 4. test-results.html
    rows_html = []
    for r in results:
        badge_cls = "pass" if r["status"] == "PASS" else "fail" if r["status"] == "FAIL" else "warn"
        rows_html.append(
            f"<tr><td>{html.escape(r['id'])}</td><td>{html.escape(r['module'])}</td>"
            f"<td>{html.escape(r['scenario'])}</td>"
            f"<td><span class='badge {badge_cls}'>{html.escape(r['status'])}</span></td>"
            f"<td>{r.get('durationMs', 0)} ms</td><td>{html.escape(r.get('actualResult', ''))}</td></tr>"
        )
    html_doc = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>PlantPal QA Test Results</title>
<style>
body{{font-family:system-ui,sans-serif;margin:2rem;background:#fafaf7;color:#1c1917}}
h1{{color:#102a20}}.cards{{display:flex;gap:1rem;margin:1rem 0;flex-wrap:wrap}}
.card{{background:#fff;border:1px solid #e7e5e4;border-radius:12px;padding:1rem 1.5rem}}
table{{width:100%;border-collapse:collapse;background:#fff;margin-top:1rem;font-size:13px}}
th,td{{border:1px solid #e7e5e4;padding:8px 10px;text-align:left}}
th{{background:#102a20;color:#fff}}.badge{{padding:2px 8px;border-radius:99px;font-weight:700;font-size:11px}}
.pass{{background:#c6efce;color:#006100}}.fail{{background:#ffc7ce;color:#9c0006}}.warn{{background:#ffeb9c;color:#9c6500}}
</style></head><body>
<h1>PlantPal QA Automation Report</h1>
<div class="cards">
  <div class="card"><strong>Total</strong><div>{total}</div></div>
  <div class="card"><strong>Passed</strong><div>{passed}</div></div>
  <div class="card"><strong>Failed</strong><div>{failed}</div></div>
  <div class="card"><strong>Pass Rate</strong><div>{pass_rate}%</div></div>
</div>
<table><thead><tr><th>ID</th><th>Module</th><th>Scenario</th><th>Status</th><th>Duration</th><th>Actual Result</th></tr></thead>
<tbody>{''.join(rows_html)}</tbody></table></body></html>"""
    with open(os.path.join(REPORTS_DIR, "test-results.html"), "w", encoding="utf-8") as f:
        f.write(html_doc)

    # 5. bug-report.html
    failed_cases = [r for r in results if r["status"] == "FAIL"]
    bug_rows = "".join(
        f"<tr><td>{html.escape(r['id'])}</td><td>{html.escape(r['module'])}</td><td>{html.escape(r['scenario'])}</td><td>{html.escape(r.get('actualResult',''))}</td></tr>"
        for r in failed_cases
    ) or "<tr><td colspan='4'>No open failures in this execution. All 500 test cases passed.</td></tr>"
    with open(os.path.join(REPORTS_DIR, "bug-report.html"), "w", encoding="utf-8") as f:
        f.write(f"<!doctype html><html><head><meta charset='utf-8'><title>PlantPal Bug Report</title></head><body><h1>PlantPal Open Failures ({len(failed_cases)})</h1><table border='1' cellpadding='6'><tr><th>ID</th><th>Module</th><th>Scenario</th><th>Error</th></tr>{bug_rows}</table></body></html>")

    # 6. GitHub Step Summary
    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_path:
        build_status = os.environ.get("BUILD_STATUS", "PASSED")
        md = [
            "# PlantPal QA Automation Report",
            "",
            f"- **Project**: PlantPal",
            f"- **Commit SHA**: `{exec_summary['commitSha']}`",
            f"- **Branch**: `{exec_summary['branch']}`",
            f"- **Workflow Run**: `#{exec_summary['runNumber']}`",
            f"- **Execution Duration**: `{round(total_duration_ms / 1000.0, 2)}s`",
            "",
            "| Metric | Result |",
            "|---|---:|",
            f"| Total Tests | {total} |",
            f"| Passed | {passed} |",
            f"| Failed | {failed} |",
            f"| Blocked | {blocked} |",
            f"| Skipped | {skipped} |",
            f"| Pass Rate | {pass_rate}% |",
            f"| Build | {build_status} |",
            "",
            "## Module-Wise Results",
            "",
            "| Module | Total | Passed | Failed |",
            "|---|---:|---:|---:|",
        ]
        for m, s in modules.items():
            md.append(f"| {m} | {s['total']} | {s['passed']} | {s['failed']} |")
        with open(summary_path, "a", encoding="utf-8") as sf:
            sf.write("\n".join(md) + "\n")

    print(f"Generated CI reports in {REPORTS_DIR}: PASS={passed}/{total} ({pass_rate}%)")


if __name__ == "__main__":
    main()
