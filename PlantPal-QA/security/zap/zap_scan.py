import os
from zapv2 import ZAPv2

ZAP_API_KEY = os.getenv("ZAP_API_KEY", "")
ZAP_PROXY = os.getenv("ZAP_PROXY", "http://127.0.0.1:8080")
TARGET_URL = os.getenv("PLANTPAL_BASE_URL", "http://localhost:3000")


def run_zap_baseline():
    zap = ZAPv2(apikey=ZAP_API_KEY, proxies={"http": ZAP_PROXY, "https": ZAP_PROXY})
    zap.urlopen(TARGET_URL)
    scan_id = zap.spider.scan(TARGET_URL)
    return {"scan_id": scan_id, "target": TARGET_URL}
