"""Unit tests for weather-lookup. Stdlib only; no network in these tests."""

from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app  # noqa: E402


def forecast_payload(
    *,
    current_time: str = "2026-07-22T12:00",
    daily_times: list[str] | None = None,
    weathercodes: list[int | None] | None = None,
    max_values: list[float | None] | None = None,
    min_values: list[float | None] | None = None,
    current_code: int = 1,
) -> dict[str, object]:
    dates = daily_times or [
        "2026-07-22",
        "2026-07-23",
        "2026-07-24",
        "2026-07-25",
        "2026-07-26",
    ]
    return {
        "current_weather": {
            "time": current_time,
            "temperature": 20.0,
            "windspeed": 12.3,
            "weathercode": current_code,
        },
        "daily": {
            "time": dates,
            "weathercode": weathercodes or [1, 2, 3, 4, 5],
            "temperature_2m_max": max_values or [20.0, 21.0, 22.0, 23.0, 24.0],
            "temperature_2m_min": min_values or [10.0, 11.0, 12.0, 13.0, 14.0],
        },
    }


def compare_payload(city_a_response: dict[str, object], city_b_response: dict[str, object]) -> dict[str, object]:
    return {
        "cities": [
            {"slot": "city_a", "query": "Copenhagen", "response": city_a_response},
            {"slot": "city_b", "query": "Oslo", "response": city_b_response},
        ]
    }


class RoutingTests(unittest.TestCase):
    def test_root_serves_html(self):
        status, ctype, body = app.route_response("/")
        self.assertEqual(status, 200)
        self.assertIn("text/html", ctype)
        self.assertIn(b"Weather Lookup", body)
        self.assertIn("WEATHER LAB — EPIC v2".encode("utf-8"), body)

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

    def test_compare_route_trims_values_and_preserves_order(self):
        responses = [
            {"city": "Copenhagen", "daily_forecast": [{"date": "2026-07-23"}]},
            {"city": "Oslo", "forecast_notice": "partial"},
        ]
        with mock.patch.object(app, "current_weather", side_effect=responses) as current_weather:
            status, _, body = app.route_response(
                "/api/weather/compare?city_a=%20Copenhagen%20&city_b=%20Oslo%20&ignored=1"
            )
        result = json.loads(body)
        self.assertEqual(status, 200)
        self.assertEqual(
            result,
            {
                "cities": [
                    {
                        "slot": "city_a",
                        "query": "Copenhagen",
                        "response": responses[0],
                    },
                    {
                        "slot": "city_b",
                        "query": "Oslo",
                        "response": responses[1],
                    },
                ]
            },
        )
        current_weather.assert_has_calls([mock.call("Copenhagen"), mock.call("Oslo")])
        self.assertEqual(current_weather.call_count, 2)

    def test_compare_route_keeps_mixed_results_in_200(self):
        responses = [
            {"city": "Copenhagen", "daily_forecast": [{"date": "2026-07-23"}]},
            {"error": "forecast_unavailable", "message": "offline"},
        ]
        with mock.patch.object(app, "current_weather", side_effect=responses):
            status, _, body = app.route_response("/api/weather/compare?city_a=Copenhagen&city_b=Oslo")
        result = json.loads(body)
        self.assertEqual(status, 200)
        self.assertEqual(result["cities"][0]["response"], responses[0])
        self.assertEqual(result["cities"][1]["response"], responses[1])

    def test_compare_route_keeps_double_failures_in_200(self):
        responses = [
            {"error": "unknown_city", "message": "missing"},
            {"error": "forecast_unavailable", "message": "offline"},
        ]
        with mock.patch.object(app, "current_weather", side_effect=responses):
            status, _, body = app.route_response("/api/weather/compare?city_a=Atlantis&city_b=Oslo")
        result = json.loads(body)
        self.assertEqual(status, 200)
        self.assertEqual(result["cities"][0]["response"], responses[0])
        self.assertEqual(result["cities"][1]["response"], responses[1])

    def test_weather_error_is_400(self):
        with mock.patch.object(app, "current_weather",
                               return_value={"error": "unknown_city", "message": "no"}):
            status, _, _ = app.route_response("/api/weather?city=zzz")
        self.assertEqual(status, 400)

    def test_compare_route_returns_ordered_slots_and_trims_queries(self):
        responses = [
            {"city": "Copenhagen", "temperature_c": 18.4, "source": "open-meteo"},
            {"city": "Oslo", "temperature_c": 11.7, "source": "open-meteo"},
        ]
        with mock.patch.object(app, "current_weather", side_effect=responses) as current_weather:
            status, ctype, body = app.route_response(
                "/api/weather/compare?city_a=%20Copenhagen%20&city_b=Oslo"
            )
        result = json.loads(body)
        self.assertEqual(status, 200)
        self.assertIn("application/json", ctype)
        self.assertEqual([slot["slot"] for slot in result["cities"]], ["city_a", "city_b"])
        self.assertEqual([slot["query"] for slot in result["cities"]], ["Copenhagen", "Oslo"])
        self.assertEqual(result["cities"][0]["response"]["city"], "Copenhagen")
        self.assertEqual(result["cities"][1]["response"]["city"], "Oslo")
        self.assertEqual(current_weather.call_args_list, [mock.call("Copenhagen"), mock.call("Oslo")])

    def test_compare_route_preserves_mixed_response_families(self):
        city_a_response = {
            "city": "Copenhagen",
            "temperature_c": 18.4,
            "daily_forecast": forecast_payload()["daily"]["time"][:0],
        }
        city_b_response = {"error": "unknown_city", "message": "Could not find a city named 'Atlantis'."}
        with mock.patch.object(app, "current_weather", side_effect=[city_a_response, city_b_response]):
            status, _, body = app.route_response("/api/weather/compare?city_a=Copenhagen&city_b=Atlantis")
        result = json.loads(body)
        self.assertEqual(status, 200)
        self.assertNotIn("error", result["cities"][0]["response"])
        self.assertEqual(result["cities"][1]["response"]["error"], "unknown_city")

    def test_compare_route_handles_forecast_notice_and_forecast_unavailable_slots(self):
        city_a_response = {
            "city": "Copenhagen",
            "temperature_c": 18.4,
            "forecast_notice": "Forecast data was available for the city, but a complete four-day local forecast could not be assembled.",
        }
        city_b_response = {
            "city": "Oslo",
            "error": "forecast_unavailable",
            "message": "Located the city, but the live forecast service is unreachable.",
        }
        with mock.patch.object(app, "current_weather", side_effect=[city_a_response, city_b_response]):
            status, _, body = app.route_response("/api/weather/compare?city_a=Copenhagen&city_b=Oslo")
        result = json.loads(body)
        self.assertEqual(status, 200)
        self.assertIn("forecast_notice", result["cities"][0]["response"])
        self.assertEqual(result["cities"][1]["response"]["error"], "forecast_unavailable")

    def test_compare_route_rejects_invalid_requests(self):
        invalid_paths = [
            "/api/weather/compare",
            "/api/weather/compare?city_a=Copenhagen",
            "/api/weather/compare?city_b=Oslo",
            "/api/weather/compare?city_a=&city_b=Oslo",
            "/api/weather/compare?city_a=%20%20&city_b=Oslo",
            "/api/weather/compare?city_a=Copenhagen&city_b=copenhagen",
            "/api/weather/compare?city_a=Copenhagen%20&city_b=%20copenhagen%20",
            "/api/weather/compare?city_a=Copenhagen&city_a=Oslo&city_b=Paris",
            "/api/weather/compare?city_a=Copenhagen&city_b=Oslo&city_b=Paris",
        ]
        for path in invalid_paths:
            with self.subTest(path=path):
                status, _, body = app.route_response(path)
                self.assertEqual(status, 400)
                self.assertEqual(json.loads(body)["error"], "invalid_compare_request")

    def test_compare_route_calls_current_weather_once_per_slot(self):
        city_a_response = {"city": "Copenhagen", "temperature_c": 18.4, "temperature_c_max": None}
        city_b_response = {"city": "Oslo", "temperature_c": 11.7, "temperature_c_min": None}
        with mock.patch.object(app, "current_weather", side_effect=[city_a_response, city_b_response]) as current_weather:
            status, _, body = app.route_response("/api/weather/compare?city_a=Copenhagen&city_b=Oslo")
        result = json.loads(body)
        self.assertEqual(status, 200)
        self.assertEqual(current_weather.call_count, 2)
        self.assertEqual(result["cities"][0]["response"]["temperature_c"], 18.4)
        self.assertEqual(result["cities"][1]["response"]["temperature_c"], 11.7)

    def test_weather_full_success_returns_four_future_rows(self):
        payload = forecast_payload()
        with mock.patch.object(app, "geocode", return_value=(55.6761, 12.5683, "Copenhagen")), \
             mock.patch.object(app, "_get_json", return_value=payload) as get_json:
            status, _, body = app.route_response("/api/weather?city=Copenhagen")
        result = json.loads(body)
        self.assertEqual(status, 200)
        self.assertEqual(result["city"], "Copenhagen")
        self.assertNotIn("forecast_notice", result)
        self.assertEqual(
            [row["date"] for row in result["daily_forecast"]],
            ["2026-07-23", "2026-07-24", "2026-07-25", "2026-07-26"],
        )
        self.assertEqual(len(result["daily_forecast"]), 4)
        self.assertEqual(result["daily_forecast"][0]["weathercode"], 2)
        self.assertEqual(result["daily_forecast"][0]["conditions"], "partly cloudy")
        get_json.assert_called_once()

    def test_weather_tomorrow_start_uses_local_dates(self):
        payload = forecast_payload(
            current_time="2026-07-23T00:15",
            daily_times=[
                "2026-07-23",
                "2026-07-24",
                "2026-07-25",
                "2026-07-26",
                "2026-07-27",
            ],
        )
        with mock.patch.object(app, "geocode", return_value=(55.6761, 12.5683, "Copenhagen")), \
             mock.patch.object(app, "_get_json", return_value=payload):
            _, _, body = app.route_response("/api/weather?city=Copenhagen")
        result = json.loads(body)
        self.assertEqual(
            [row["date"] for row in result["daily_forecast"]],
            ["2026-07-24", "2026-07-25", "2026-07-26", "2026-07-27"],
        )

    def test_unknown_city_stays_bad_request(self):
        with mock.patch.object(app, "current_weather",
                               return_value={"error": "unknown_city", "message": "no"}):
            status, _, body = app.route_response("/api/weather?city=zzz")
        self.assertEqual(status, 400)
        self.assertEqual(json.loads(body)["error"], "unknown_city")

    def test_compare_route_rejects_invalid_requests(self):
        invalid_requests = [
            "/api/weather/compare",
            "/api/weather/compare?city_a=Copenhagen",
            "/api/weather/compare?city_b=Oslo",
            "/api/weather/compare?city_a=%20&city_b=Oslo",
            "/api/weather/compare?city_a=Copenhagen&city_b=%20",
            "/api/weather/compare?city_a=Copenhagen&city_b=copenhagen",
            "/api/weather/compare?city_a=Copenhagen&city_a=Oslo&city_b=Oslo",
            "/api/weather/compare?city_a=Copenhagen&city_b=Oslo&city_b=Bergen",
            "/api/weather/compare?city_a=%20Copenhagen%20&city_b=%20copenhagen%20",
        ]
        for request_path in invalid_requests:
            with self.subTest(request_path=request_path):
                status, _, body = app.route_response(request_path)
                self.assertEqual(status, 400)
                self.assertEqual(json.loads(body), app.COMPARE_REQUEST_ERROR)

    def test_compare_route_ignores_unrelated_query_params(self):
        with mock.patch.object(app, "current_weather", side_effect=[{"ok": 1}, {"ok": 2}]):
            status, _, body = app.route_response(
                "/api/weather/compare?city_a=Copenhagen&city_b=Oslo&foo=bar&baz=1"
            )
        result = json.loads(body)
        self.assertEqual(status, 200)
        self.assertEqual([city["query"] for city in result["cities"]], ["Copenhagen", "Oslo"])

    def test_forecast_only_failure_returns_notice(self):
        payload = forecast_payload(
            daily_times=[
                "2026-07-22",
                "2026-07-23",
                "2026-07-24",
            ],
        )
        with mock.patch.object(app, "geocode", return_value=(55.6761, 12.5683, "Copenhagen")), \
             mock.patch.object(app, "_get_json", return_value=payload):
            status, _, body = app.route_response("/api/weather?city=Copenhagen")
        result = json.loads(body)
        self.assertEqual(status, 200)
        self.assertIn("forecast_notice", result)
        self.assertNotIn("daily_forecast", result)
        self.assertTrue(result["forecast_notice"])

    def test_malformed_daily_arrays_emit_notice_not_partial_rows(self):
        payload = forecast_payload(
            weathercodes=[1, 2, 3, 4],
            daily_times=[
                "2026-07-22",
                "2026-07-23",
                "2026-07-24",
                "2026-07-25",
                "2026-07-26",
            ],
        )
        with mock.patch.object(app, "geocode", return_value=(55.6761, 12.5683, "Copenhagen")), \
             mock.patch.object(app, "_get_json", return_value=payload):
            _, _, body = app.route_response("/api/weather?city=Copenhagen")
        result = json.loads(body)
        self.assertIn("forecast_notice", result)
        self.assertNotIn("daily_forecast", result)

    def test_unknown_forecast_weather_code_maps_to_unknown(self):
        payload = forecast_payload(weathercodes=[1, 999, 3, 4, 5])
        with mock.patch.object(app, "geocode", return_value=(55.6761, 12.5683, "Copenhagen")), \
             mock.patch.object(app, "_get_json", return_value=payload):
            _, _, body = app.route_response("/api/weather?city=Copenhagen")
        result = json.loads(body)
        self.assertEqual(result["daily_forecast"][0]["conditions"], "unknown")

    def test_null_min_max_values_are_preserved(self):
        payload = forecast_payload(
            max_values=[20.0, None, 22.0, 23.0, 24.0],
            min_values=[10.0, 11.0, None, 13.0, 14.0],
        )
        with mock.patch.object(app, "geocode", return_value=(55.6761, 12.5683, "Copenhagen")), \
             mock.patch.object(app, "_get_json", return_value=payload):
            _, _, body = app.route_response("/api/weather?city=Copenhagen")
        result = json.loads(body)
        self.assertIsNone(result["daily_forecast"][0]["temperature_c_max"])
        self.assertIsNone(result["daily_forecast"][1]["temperature_c_min"])

    def test_current_weather_failure_remains_an_error(self):
        with mock.patch.object(app, "geocode", return_value=(55.6761, 12.5683, "Copenhagen")), \
             mock.patch.object(app, "_get_json", side_effect=RuntimeError("offline")):
            status, _, body = app.route_response("/api/weather?city=Copenhagen")
        result = json.loads(body)
        self.assertEqual(status, 400)
        self.assertEqual(result["error"], "forecast_unavailable")
        self.assertNotIn("forecast_notice", result)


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

    def test_current_weather_success_includes_daily_forecast(self):
        with mock.patch.object(app, "geocode", return_value=(1.0, 2.0, "X")), \
             mock.patch.object(app, "_get_json", return_value=forecast_payload()):
            result = app.current_weather("X")
        self.assertIn("daily_forecast", result)
        self.assertEqual(len(result["daily_forecast"]), 4)
        self.assertNotIn("forecast_notice", result)


if __name__ == "__main__":
    unittest.main()
