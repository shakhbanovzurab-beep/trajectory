"""Currency conversion with live CBR rates."""

import logging
import time

import httpx

logger = logging.getLogger(__name__)

_CBR_URL = "https://www.cbr-xml-daily.ru/daily_json.js"
_CACHE_TTL = 6 * 3600  # 6 hours

# CBR code → HH/DSJ code mapping
_CBR_MAP = {
    "USD": "USD",
    "EUR": "EUR",
    "KZT": "KZT",
    "UZS": "UZS",
    "BYN": "BYR",
    "GEL": "GEL",
    "UAH": "UAH",
    "AZN": "AZN",
    "KGS": "KGS",
}

# Fallback rates (used if CBR API is unavailable)
_FALLBACK: dict[str, float] = {
    "RUR": 1.0, "RUB": 1.0,
    "USD": 81.0, "EUR": 93.0, "KZT": 0.18,
    "UZS": 0.006, "BYR": 25.0, "GEL": 30.0,
    "UAH": 2.2, "AZN": 48.0, "KGS": 0.9,
}

_cached_rates: dict[str, float] = {}
_cached_at: float = 0


def _fetch_cbr_rates() -> dict[str, float]:
    """Fetch current exchange rates from CBR."""
    try:
        resp = httpx.get(_CBR_URL, timeout=10)
        resp.raise_for_status()
        data = resp.json()
        valutes = data.get("Valute", {})

        rates: dict[str, float] = {"RUR": 1.0, "RUB": 1.0}
        for cbr_code, our_code in _CBR_MAP.items():
            info = valutes.get(cbr_code)
            if info:
                rates[our_code] = round(info["Value"] / info["Nominal"], 4)

        logger.info("CBR rates updated: USD=%.2f EUR=%.2f", rates.get("USD", 0), rates.get("EUR", 0))
        return rates
    except Exception as exc:
        logger.warning("CBR fetch failed, using fallback: %s", exc)
        return {}


def get_rates() -> dict[str, float]:
    """Get current rates, cached for 6 hours."""
    global _cached_rates, _cached_at
    now = time.time()
    if _cached_rates and (now - _cached_at) < _CACHE_TTL:
        return _cached_rates

    fresh = _fetch_cbr_rates()
    if fresh:
        _cached_rates = fresh
        _cached_at = now
        return fresh

    if _cached_rates:
        return _cached_rates
    return _FALLBACK


def get_rate(currency: str) -> float:
    """Get RUB rate for a single currency."""
    return get_rates().get(currency, 1.0)


def to_rub(amount: int | None, currency: str | None, gross: bool = False) -> int | None:
    if amount is None or currency is None:
        return amount
    rate = get_rate(currency)
    rub = int(amount * rate)
    if gross:
        rub = int(rub * 0.87)
    return rub
