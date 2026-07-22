# Wiki Index

This repository is a stdlib-only weather lookup service.

## Canonical Pages

- [API contract](../contracts.md)
- [Decision records](decisions/BT1-201-compare-api.md)

## Service Surface

- `GET /` serves the web UI.
- `GET /healthz` and `GET /api/status` return service health.
- `GET /api/weather?city=<city>` returns current weather and, when available, a four-day local forecast.
- `GET /api/weather/compare?city_a=<city>&city_b=<city>` returns two single-city weather responses for side-by-side comparison.

## Verification

- Unit suite: `python3 -m unittest discover -s tests -v`
- Browser suite: `playwright test`
- Full repo check: `./scripts/check.sh`

The browser suite mocks `/api/weather` responses in Playwright so it is
deterministic and does not require live Open-Meteo access.
