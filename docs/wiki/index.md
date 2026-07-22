# Wiki Index

This repository is a stdlib-only weather lookup service.

## Canonical Pages

- [API contract](../contracts.md)

## Service Surface

- `GET /` serves the web UI.
- `GET /healthz` and `GET /api/status` return service health.
- `GET /api/weather?city=<city>` returns current weather and, when available, a four-day local forecast.

