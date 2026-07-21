# weather-lookup

A tiny city → current-weather web app. Stdlib-only Python HTTP server, so it
builds and runs with no dependency install.

## Run
```bash
python app.py        # serves on $PORT (default 8080)
# open http://localhost:8080
```

## Endpoints
- `GET /` — the web UI
- `GET /api/weather?city=Copenhagen` — current weather as JSON
- `GET /healthz` — health check

Weather comes from the free, key-less [Open-Meteo](https://open-meteo.com) API,
with a small built-in fallback so the app still answers offline.

## Test
```bash
python -m unittest discover -s tests -v
```

## Deploy
Container: `docker build -t weather-lookup . && docker run -p 8080:8080 weather-lookup`.
Binds `PORT`; health at `/healthz`.
