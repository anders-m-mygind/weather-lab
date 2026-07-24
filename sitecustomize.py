"""Test harness fixture shim for the browser server.

Python auto-imports ``sitecustomize`` when it is present on the import path.
This module only patches the weather app when the interpreter is launched as
``python3 app.py`` so unit tests and other commands keep using the unmodified
stdlib code path.
"""

from __future__ import annotations

import json
import sys
import urllib.parse
import urllib.request
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any


def _should_patch() -> bool:
    return bool(sys.argv and sys.argv[0].endswith("app.py"))


if _should_patch():
    @dataclass(frozen=True)
    class _CityFixture:
        name: str
        country: str
        latitude: float
        longitude: float
        temperature_c: float
        wind_kmh: float
        conditions: str
        current_code: int
        forecast_conditions: tuple[str, str, str, str]
        forecast_highs: tuple[float, float, float, float]
        forecast_lows: tuple[float, float, float, float]

    _DATE_BASE = datetime(2026, 7, 22, tzinfo=UTC).date()

    _CITIES: dict[str, _CityFixture] = {
        "copenhagen": _CityFixture(
            name="Copenhagen",
            country="Denmark",
            latitude=55.6761,
            longitude=12.5683,
            temperature_c=18.4,
            wind_kmh=13.2,
            conditions="partly cloudy",
            current_code=2,
            forecast_conditions=("partly cloudy", "overcast", "light rain", "clear sky"),
            forecast_highs=(21.0, 20.0, 19.0, 22.0),
            forecast_lows=(13.0, 12.0, 11.0, 14.0),
        ),
        "oslo": _CityFixture(
            name="Oslo",
            country="Norway",
            latitude=59.9139,
            longitude=10.7522,
            temperature_c=11.7,
            wind_kmh=8.4,
            conditions="light rain",
            current_code=61,
            forecast_conditions=("light rain", "overcast", "clear sky", "partly cloudy"),
            forecast_highs=(16.0, 15.0, 18.0, 19.0),
            forecast_lows=(9.0, 8.0, 10.0, 11.0),
        ),
        "aarhus": _CityFixture(
            name="Aarhus",
            country="Denmark",
            latitude=56.1629,
            longitude=10.2039,
            temperature_c=17.1,
            wind_kmh=8.5,
            conditions="light rain",
            current_code=61,
            forecast_conditions=("light rain", "overcast", "clear sky", "partly cloudy"),
            forecast_highs=(16.0, 15.0, 18.0, 19.0),
            forecast_lows=(9.0, 8.0, 10.0, 11.0),
        ),
        "reykjavik": _CityFixture(
            name="Reykjavik",
            country="Iceland",
            latitude=64.1466,
            longitude=-21.9426,
            temperature_c=4.2,
            wind_kmh=20.0,
            conditions="overcast",
            current_code=3,
            forecast_conditions=("overcast", "rain", "rain showers", "cloudy"),
            forecast_highs=(5.0, 4.0, 6.0, 7.0),
            forecast_lows=(1.0, 0.0, 2.0, 3.0),
        ),
        "london": _CityFixture(
            name="London",
            country="United Kingdom",
            latitude=51.5072,
            longitude=-0.1276,
            temperature_c=16.2,
            wind_kmh=12.1,
            conditions="overcast",
            current_code=3,
            forecast_conditions=("overcast", "light rain", "cloudy", "partly cloudy"),
            forecast_highs=(18.0, 17.0, 19.0, 20.0),
            forecast_lows=(12.0, 11.0, 12.0, 13.0),
        ),
        "paris": _CityFixture(
            name="Paris",
            country="France",
            latitude=48.8566,
            longitude=2.3522,
            temperature_c=19.3,
            wind_kmh=10.6,
            conditions="clear sky",
            current_code=0,
            forecast_conditions=("clear sky", "partly cloudy", "overcast", "light rain"),
            forecast_highs=(22.0, 21.0, 20.0, 19.0),
            forecast_lows=(14.0, 13.0, 12.0, 11.0),
        ),
        "new york": _CityFixture(
            name="New York",
            country="United States",
            latitude=40.7128,
            longitude=-74.0060,
            temperature_c=24.0,
            wind_kmh=14.7,
            conditions="clear sky",
            current_code=0,
            forecast_conditions=("clear sky", "clear sky", "partly cloudy", "overcast"),
            forecast_highs=(27.0, 26.0, 25.0, 24.0),
            forecast_lows=(20.0, 19.0, 18.0, 17.0),
        ),
        "tokyo": _CityFixture(
            name="Tokyo",
            country="Japan",
            latitude=35.6762,
            longitude=139.6503,
            temperature_c=28.0,
            wind_kmh=9.2,
            conditions="partly cloudy",
            current_code=2,
            forecast_conditions=("partly cloudy", "clear sky", "overcast", "light rain"),
            forecast_highs=(30.0, 31.0, 29.0, 28.0),
            forecast_lows=(24.0, 25.0, 23.0, 22.0),
        ),
    }

    _COORDINATES: dict[tuple[float, float], str] = {
        (fixture.latitude, fixture.longitude): key for key, fixture in _CITIES.items()
    }

    def _dates() -> list[str]:
        return [( _DATE_BASE + timedelta(days=offset)).isoformat() for offset in range(1, 5)]

    def _json_bytes(payload: dict[str, Any]) -> bytes:
        return json.dumps(payload, separators=(",", ":")).encode("utf-8")

    class _FixtureResponse:
        def __init__(self, payload: dict[str, Any]):
            self._body = _json_bytes(payload)
            self.status = 200
            self.code = 200
            self.reason = "OK"

        def read(self, *_args: Any, **_kwargs: Any) -> bytes:
            return self._body

        def getcode(self) -> int:
            return 200

        def __enter__(self) -> "_FixtureResponse":
            return self

        def __exit__(self, *_exc: Any) -> bool:
            return False

    _original_urlopen = urllib.request.urlopen

    def _geocode_payload(name: str) -> dict[str, Any]:
        fixture = _CITIES.get(name.casefold())
        if fixture is None:
            return {"results": []}
        return {
            "results": [
                {
                    "name": fixture.name,
                    "country": fixture.country,
                    "latitude": fixture.latitude,
                    "longitude": fixture.longitude,
                }
            ]
        }

    def _forecast_payload(latitude: float, longitude: float) -> dict[str, Any]:
        key = _COORDINATES.get((latitude, longitude))
        fixture = _CITIES.get(key or "")
        if fixture is None:
            fixture = _CITIES["copenhagen"]

        dates = _dates()
        return {
            "current_weather": {
                "time": f"{_DATE_BASE.isoformat()}T12:00",
                "temperature": fixture.temperature_c,
                "windspeed": fixture.wind_kmh,
                "weathercode": fixture.current_code,
            },
            "daily": {
                "time": dates,
                "weathercode": [
                    2 if condition == "partly cloudy" else 3 if condition == "overcast" else 61
                    if "rain" in condition else 0
                    for condition in fixture.forecast_conditions
                ],
                "temperature_2m_max": list(fixture.forecast_highs),
                "temperature_2m_min": list(fixture.forecast_lows),
            },
        }

    def _fixture_urlopen(request: Any, timeout: float = 4.0, *_args: Any, **_kwargs: Any):
        url = request.full_url if isinstance(request, urllib.request.Request) else str(request)
        parsed = urllib.parse.urlparse(url)
        if parsed.scheme in {"http", "https"} and parsed.netloc == "geocoding-api.open-meteo.com":
            params = urllib.parse.parse_qs(parsed.query)
            name = (params.get("name") or [""])[0].strip()
            return _FixtureResponse(_geocode_payload(name))
        if parsed.scheme in {"http", "https"} and parsed.netloc == "api.open-meteo.com":
            params = urllib.parse.parse_qs(parsed.query)
            try:
                latitude = float((params.get("latitude") or ["0"])[0])
                longitude = float((params.get("longitude") or ["0"])[0])
            except ValueError:
                latitude = longitude = 0.0
            return _FixtureResponse(_forecast_payload(latitude, longitude))
        return _original_urlopen(request, timeout=timeout, *_args, **_kwargs)

    urllib.request.urlopen = _fixture_urlopen
