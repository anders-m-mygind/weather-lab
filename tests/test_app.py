"""Unit tests for weather-lookup. Stdlib only; no network in these tests."""

from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app  # noqa: E402


class RoutingTests(unittest.TestCase):
    def test_root_serves_html(self):
        status, ctype, body = app.route_response("/")
        self.assertEqual(status, 200)
        self.assertIn("text/html", ctype)
        self.assertIn(b"Weather Lookup", body)

    def test_healthz_ok(self):
        status, ctype, body = app.route_response("/healthz")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)["status"], "ok")

    def test_unknown_route_404(self):
        status, _, body = app.route_response("/nope")
        self.assertEqual(status, 404)
        self.assertEqual(json.loads(body)["error"], "not_found")

    def test_weather_route_uses_lookup(self):
        with mock.patch.object(app, "current_weather",
                               return_value={"city": "Testville", "temperature_c": 9}):
            status, ctype, body = app.route_response("/api/weather?city=Testville")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)["city"], "Testville")

    def test_weather_error_is_400(self):
        with mock.patch.object(app, "current_weather",
                               return_value={"error": "unknown_city", "message": "no"}):
            status, _, _ = app.route_response("/api/weather?city=zzz")
        self.assertEqual(status, 400)


class GeocodeTests(unittest.TestCase):
    def test_fallback_used_when_api_fails(self):
        with mock.patch.object(app, "_get_json", side_effect=RuntimeError("offline")):
            located = app.geocode("Copenhagen")
        self.assertIsNotNone(located)
        lat, lon, label = located
        self.assertAlmostEqual(lat, 55.6761, places=2)
        self.assertEqual(label, "Copenhagen")

    def test_unknown_city_returns_none(self):
        with mock.patch.object(app, "_get_json", side_effect=RuntimeError("offline")):
            self.assertIsNone(app.geocode("Nowherecityxyz"))

    def test_empty_city_returns_none(self):
        self.assertIsNone(app.geocode("   "))


class CurrentWeatherTests(unittest.TestCase):
    def test_unknown_city_reports_error(self):
        with mock.patch.object(app, "geocode", return_value=None):
            result = app.current_weather("zzz")
        self.assertEqual(result["error"], "unknown_city")

    def test_forecast_unavailable_is_graceful(self):
        with mock.patch.object(app, "geocode", return_value=(1.0, 2.0, "X")), \
             mock.patch.object(app, "_get_json", side_effect=RuntimeError("offline")):
            result = app.current_weather("X")
        self.assertEqual(result["error"], "forecast_unavailable")
        self.assertEqual(result["city"], "X")


if __name__ == "__main__":
    unittest.main()
