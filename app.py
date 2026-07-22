"""weather-lookup: a tiny city -> current-weather web app.

Stdlib only, so it builds and runs with no dependency install. Looks up a city's
coordinates and current weather from the free, key-less Open-Meteo API, and falls
back to a small built-in sample when the network is unavailable so the app still
responds. Binds the PORT environment variable and exposes /healthz.
"""

from __future__ import annotations

import json
import os
import time
import urllib.parse
import urllib.request
from datetime import UTC, datetime, timedelta
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

STARTED_AT = time.monotonic()
ROOT = Path(__file__).resolve().parent
INDEX_HTML = (ROOT / "index.html").read_bytes()

GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
COMPARE_REQUEST_ERROR = {
    "error": "invalid_compare_request",
    "message": "Provide two distinct non-empty cities using city_a and city_b.",
}

# Offline fallback so the app answers even without external network. Coordinates
# are approximate; used only when the live geocoder cannot be reached.
FALLBACK_CITIES: dict[str, tuple[float, float]] = {
    "copenhagen": (55.6761, 12.5683),
    "london": (51.5072, -0.1276),
    "new york": (40.7128, -74.0060),
    "tokyo": (35.6762, 139.6503),
    "paris": (48.8566, 2.3522),
}

# Open-Meteo weather codes -> human text (subset).
WEATHER_CODES: dict[int, str] = {
    0: "clear sky", 1: "mainly clear", 2: "partly cloudy", 3: "overcast",
    45: "fog", 48: "depositing rime fog", 51: "light drizzle", 61: "light rain",
    63: "rain", 65: "heavy rain", 71: "light snow", 73: "snow", 75: "heavy snow",
    80: "rain showers", 95: "thunderstorm",
}


def _get_json(url: str, params: dict[str, Any], timeout: float = 4.0) -> Any:
    query = urllib.parse.urlencode(params)
    req = urllib.request.Request(f"{url}?{query}", headers={"User-Agent": "weather-lookup/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _forecast_request(lat: float, lon: float) -> dict[str, Any]:
    return {
        "latitude": lat,
        "longitude": lon,
        "current_weather": "true",
        "daily": "weathercode,temperature_2m_max,temperature_2m_min",
        "timezone": "auto",
    }


def geocode(city: str) -> tuple[float, float, str] | None:
    """Return (lat, lon, resolved_name) for a city, or None if unknown."""
    city = city.strip()
    if not city:
        return None
    try:
        data = _get_json(GEOCODE_URL, {"name": city, "count": 1})
        results = data.get("results") or []
        if results:
            top = results[0]
            label = ", ".join(p for p in (top.get("name"), top.get("country")) if p)
            return float(top["latitude"]), float(top["longitude"]), label or city
    except Exception:
        pass
    coords = FALLBACK_CITIES.get(city.lower())
    if coords:
        return coords[0], coords[1], city.title()
    return None


def _daily_forecast_rows(data: dict[str, Any]) -> list[dict[str, Any]] | None:
    current = data.get("current_weather") or {}
    daily = data.get("daily") or {}
    current_time = current.get("time")
    if not current_time:
        return None
    try:
        current_date = datetime.fromisoformat(current_time).date()
    except ValueError:
        return None

    expected_dates = [
        (current_date + timedelta(days=offset)).isoformat()
        for offset in range(1, 5)
    ]
    times = daily.get("time")
    weathercodes = daily.get("weathercode")
    max_values = daily.get("temperature_2m_max")
    min_values = daily.get("temperature_2m_min")
    arrays = (times, weathercodes, max_values, min_values)
    if not all(isinstance(values, list) for values in arrays):
        return None
    if not all(len(values) == len(times) for values in arrays):
        return None
    if len(set(times)) != len(times):
        return None

    rows: list[dict[str, Any]] = []
    for expected_date in expected_dates:
        try:
            index = times.index(expected_date)
        except ValueError:
            return None
        code = weathercodes[index]
        try:
            code_value = int(code)
        except (TypeError, ValueError):
            return None
        rows.append({
            "date": expected_date,
            "weathercode": code_value,
            "conditions": WEATHER_CODES.get(code_value, "unknown"),
            "temperature_c_max": max_values[index],
            "temperature_c_min": min_values[index],
        })
    return rows


def current_weather(city: str) -> dict[str, Any]:
    """Look up current weather for a city. Always returns a JSON-able dict."""
    located = geocode(city)
    if located is None:
        return {"error": "unknown_city", "message": f"Could not find a city named {city!r}."}
    lat, lon, label = located
    try:
        data = _get_json(FORECAST_URL, _forecast_request(lat, lon))
        cw = data.get("current_weather") or {}
        if not cw.get("time"):
            return {
                "city": label,
                "latitude": lat,
                "longitude": lon,
                "error": "forecast_unavailable",
                "message": "Located the city, but the live forecast service is unreachable.",
            }
        code = int(cw.get("weathercode", -1))
        result: dict[str, Any] = {
            "city": label,
            "latitude": lat,
            "longitude": lon,
            "temperature_c": cw.get("temperature"),
            "wind_kmh": cw.get("windspeed"),
            "conditions": WEATHER_CODES.get(code, "unknown"),
            "source": "open-meteo",
            "checked_at": datetime.now(UTC).isoformat(),
        }
        rows = _daily_forecast_rows(data)
        if rows is None:
            result["forecast_notice"] = (
                "Forecast data was available for the city, but a complete four-day "
                "local forecast could not be assembled."
            )
        else:
            result["daily_forecast"] = rows
        return result
    except Exception:
        return {
            "city": label, "latitude": lat, "longitude": lon,
            "error": "forecast_unavailable",
            "message": "Located the city, but the live forecast service is unreachable.",
        }


def _compare_cities_from_query(query: str) -> tuple[str, str] | None:
    params = urllib.parse.parse_qs(query, keep_blank_values=True)
    for key in ("city_a", "city_b"):
        values = params.get(key) or []
        if len(values) != 1:
            return None
    city_a = (params["city_a"][0]).strip()
    city_b = (params["city_b"][0]).strip()
    if not city_a or not city_b:
        return None
    if city_a.casefold() == city_b.casefold():
        return None
    return city_a, city_b


def compare_weather(city_a: str, city_b: str) -> dict[str, Any]:
    city_a = city_a.strip()
    city_b = city_b.strip()
    if not city_a or not city_b or city_a.casefold() == city_b.casefold():
        return COMPARE_REQUEST_ERROR.copy()
    return {
        "cities": [
            {
                "slot": "city_a",
                "query": city_a,
                "response": current_weather(city_a),
            },
            {
                "slot": "city_b",
                "query": city_b,
                "response": current_weather(city_b),
            },
        ]
    }


def status_payload() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "weather-lookup",
        "checked_at": datetime.now(UTC).isoformat(),
        "uptime_seconds": round(time.monotonic() - STARTED_AT, 3),
    }


def route_response(path: str) -> tuple[int, str, bytes]:
    parsed = urllib.parse.urlparse(path)
    route = parsed.path
    if route == "/":
        return HTTPStatus.OK, "text/html; charset=utf-8", INDEX_HTML
    if route in {"/healthz", "/api/status"}:
        body = json.dumps(status_payload(), separators=(",", ":")).encode()
        return HTTPStatus.OK, "application/json; charset=utf-8", body
    params = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)
    if route == "/api/weather/compare":
        compare = _compare_cities_from_query(parsed.query)
        if compare is None:
            body = json.dumps(COMPARE_REQUEST_ERROR).encode()
            return HTTPStatus.BAD_REQUEST, "application/json; charset=utf-8", body
        result = compare_weather(*compare)
        code = HTTPStatus.OK if "error" not in result else HTTPStatus.BAD_REQUEST
        body = json.dumps(result).encode()
        return code, "application/json; charset=utf-8", body
    if route == "/api/weather":
        city = (params.get("city") or [""])[0]
        result = current_weather(city)
        code = HTTPStatus.OK if "error" not in result else HTTPStatus.BAD_REQUEST
        body = json.dumps(result).encode()
        return code, "application/json; charset=utf-8", body
    body = json.dumps({"error": "not_found"}).encode()
    return HTTPStatus.NOT_FOUND, "application/json; charset=utf-8", body


class Handler(BaseHTTPRequestHandler):
    server_version = "WeatherLookup/1.0"

    def do_GET(self) -> None:  # noqa: N802 - stdlib signature
        status, content_type, body = route_response(self.path)
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_args: Any) -> None:
        return  # quiet


def main() -> None:
    port = int(os.environ.get("PORT", "8080"))
    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    print(f"weather-lookup listening on :{port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
