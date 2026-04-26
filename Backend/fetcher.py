import json
import logging
import os
import time
from typing import Optional

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.common.exceptions import WebDriverException

from config import (
    ELECTION_REGISTRY,
    ONPE_PORTAL,
    TOTALS_URL,
    PARTICIPANTS_URL,
    OVERSEAS_FILTER,
    GEO_LEVEL,
    HEADLESS,
    MAX_RETRIES,
    PAGE_WAIT,
)

logger = logging.getLogger(__name__)

# ── Browser singleton ──────────────────────────────────────────────────────

_chrome: Optional[webdriver.Chrome] = None


def _init_chrome() -> webdriver.Chrome:
    opts = Options()
    bin_path = os.environ.get("CHROME_BIN")
    if bin_path:
        opts.binary_location = bin_path
    if HEADLESS:
        opts.add_argument("--headless=new")
    opts.add_argument("--start-maximized")
    opts.add_argument("--no-sandbox")
    opts.add_argument("--disable-dev-shm-usage")
    opts.add_argument("--disable-blink-features=AutomationControlled")
    opts.add_argument(
        "user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    )
    opts.add_experimental_option("excludeSwitches", ["enable-automation"])
    opts.add_experimental_option("useAutomationExtension", False)
    browser = webdriver.Chrome(options=opts)
    browser.execute_cdp_cmd(
        "Page.addScriptToEvaluateOnNewDocument",
        {"source": "Object.defineProperty(navigator,'webdriver',{get:()=>undefined})"},
    )
    return browser


def acquire_browser() -> webdriver.Chrome:
    """Return the shared browser instance, creating it if necessary."""
    global _chrome
    if _chrome is None:
        logger.info("Launching Chrome WebDriver…")
        _chrome = _init_chrome()
        _establish_session(_chrome)
    return _chrome


def _establish_session(browser: webdriver.Chrome) -> None:
    """Navigate to the ONPE portal to obtain a valid session/cookies."""
    logger.info("Establishing ONPE session…")
    browser.get(ONPE_PORTAL)
    time.sleep(PAGE_WAIT)
    logger.info("Session established.")


def release_browser() -> None:
    """Quit the browser gracefully."""
    global _chrome
    if _chrome is None:
        return
    _urllib3 = logging.getLogger("urllib3.connectionpool")
    prev = _urllib3.level
    _urllib3.setLevel(logging.ERROR)
    try:
        _chrome.quit()
    except Exception:
        pass
    finally:
        _urllib3.setLevel(prev)
    _chrome = None
    logger.info("Chrome WebDriver released.")


# ── Low-level fetch ────────────────────────────────────────────────────────

_JS_REQUEST = """
const url = arguments[0];
const callback = arguments[arguments.length - 1];
fetch(url, {
    method: "GET",
    headers: { "Accept": "application/json, text/plain, */*" },
    credentials: "include"
})
.then(async res => {
    const text = await res.text();
    callback({ status: res.status, contentType: res.headers.get("content-type"), body: text });
})
.catch(err => callback({ error: String(err) }));
"""


def _fetch_via_browser(url: str, retries: int = MAX_RETRIES) -> dict:
    """Execute a fetch() inside the browser context and return parsed JSON."""
    browser = acquire_browser()

    for attempt in range(1, retries + 1):
        try:
            result = browser.execute_async_script(_JS_REQUEST, url)
        except WebDriverException as exc:
            logger.warning("WebDriver error on attempt %d/%d: %s", attempt, retries, exc)
            try:
                _establish_session(browser)
            except Exception:
                pass
            time.sleep(2 ** attempt)
            continue

        if "error" in result:
            logger.warning("fetch() error attempt %d/%d: %s", attempt, retries, result["error"])
            time.sleep(2 ** attempt)
            continue

        status = result.get("status")
        if status == 204:
            raise RuntimeError(f"HTTP 204 (no data) for {url}")
        if status != 200:
            logger.warning("HTTP %s attempt %d/%d for %s", status, attempt, retries, url)
            if attempt == 1:
                _establish_session(browser)
            else:
                time.sleep(2 ** attempt)
            continue

        ct = result.get("contentType") or ""
        if "application/json" not in ct:
            logger.warning("Non-JSON content-type '%s' attempt %d/%d", ct, attempt, retries)
            _establish_session(browser)
            time.sleep(2 ** attempt)
            continue

        try:
            return json.loads(result["body"])
        except json.JSONDecodeError as exc:
            logger.warning("JSON parse error attempt %d/%d: %s", attempt, retries, exc)
            time.sleep(2 ** attempt)

    raise RuntimeError(f"ONPE API unreachable after {retries} retries: {url}")


# ── URL builders ───────────────────────────────────────────────────────────

def _totals_url(election_id: int, params: str) -> str:
    return f"{TOTALS_URL}?idEleccion={election_id}&{params}"


def _participants_url(election_id: int, params: str) -> str:
    return f"{PARTICIPANTS_URL}?idEleccion={election_id}&{params}"


# ── Public API ─────────────────────────────────────────────────────────────

def quick_fetch_totals(election_key: str) -> dict:
    cfg    = ELECTION_REGISTRY[election_key]
    result = _fetch_via_browser(_totals_url(cfg["id"], cfg["national_filter"]))
    return result.get("data", {})


def fetch_national_data(election_key: str) -> dict:
    """Fetch national totals + candidates for the given election."""
    cfg    = ELECTION_REGISTRY[election_key]
    eid    = cfg["id"]
    params = cfg["national_filter"]
    totals       = _fetch_via_browser(_totals_url(eid, params))
    participants = _fetch_via_browser(_participants_url(eid, params))
    return {
        "totales":       totals.get("data", {}),
        "participantes": participants.get("data", []),
    }


def fetch_geo_data(election_key: str, level: str, ubigeo: str) -> dict:
    """
    Fetch totals + candidates for a geographic unit.
    level: "region" | "province" | "district"
    """
    cfg = ELECTION_REGISTRY[election_key]
    if level not in GEO_LEVEL:
        raise ValueError(f"Invalid level '{level}'. Use: {list(GEO_LEVEL)}")
    params       = f"{GEO_LEVEL[level]}={ubigeo}"
    totals       = _fetch_via_browser(_totals_url(cfg["id"], params))
    participants = _fetch_via_browser(_participants_url(cfg["id"], params))
    return {
        "totales":       totals.get("data", {}),
        "participantes": participants.get("data", []),
    }


def fetch_overseas_data(election_key: str) -> dict:
    """Fetch totals + candidates for votes cast abroad."""
    cfg      = ELECTION_REGISTRY[election_key]
    eid      = cfg.get("abroad_election_id") or cfg["id"]
    totals   = _fetch_via_browser(_totals_url(eid, OVERSEAS_FILTER))
    cands    = _fetch_via_browser(_participants_url(eid, OVERSEAS_FILTER))
    return {
        "totales":       totals.get("data", {}),
        "participantes": cands.get("data", []),
    }
