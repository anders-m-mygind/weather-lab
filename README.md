# weather-lookup

A tiny city → current-weather web app. Stdlib-only Python HTTP server, so it
builds and runs with no dependency install.

## Run
```bash
python3 app.py       # serves on $PORT (default 8080)
# open http://localhost:8080
```

## Endpoints
- `GET /` — the web UI
- `GET /api/weather?city=Copenhagen` — current weather as JSON
- `GET /api/weather/compare?city_a=Copenhagen&city_b=Oslo` — compare two cities in one response
- `GET /healthz` — health check

Weather comes from the free, key-less [Open-Meteo](https://open-meteo.com) API,
with a small built-in fallback so the app still answers offline.

## Test
```bash
python3 -m unittest discover -s tests -v
playwright test
./scripts/check.sh
```

The browser suite stubs `/api/weather/compare` locally, so it stays deterministic
and does not depend on live Open-Meteo access.

## Deploy
Container: `docker build -t weather-lookup . && docker run -p 8080:8080 weather-lookup`.
Binds `PORT`; health at `/healthz`.
