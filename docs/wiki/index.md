# Wiki Index

This repository is a stdlib-only weather lookup service.

## Canonical Pages

- [API contract](../contracts.md)

## Service Surface

- `GET /` serves the web UI.
- `GET /healthz` and `GET /api/status` return service health.
- `GET /api/weather?city=<city>` returns current weather and, when available, a four-day local forecast.
- `GET /api/weather/compare?city_a=<city>&city_b=<city>` returns two slot-ordered weather responses for the compare UI.
- The compare UI keeps a session-local temperature-unit toggle in the current-conditions card and converts rendered Celsius values client-side without refetching.

## Verification

- Unit suite: `python3 -m unittest discover -s tests -v`
- Browser suite: `playwright test`
- Full repo check: `./scripts/check.sh`

The browser suite exercises the real `python3 app.py` server for banner,
compare, unit-toggle, and mobile-overflow coverage. Targeted Playwright
routing is still used in dedicated edge-case tests when fixed payloads are
required.
