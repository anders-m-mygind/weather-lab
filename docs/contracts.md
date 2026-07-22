# API Contract

## `GET /api/weather?city=<city>`

Returns current weather plus a four-day daily forecast for the looked-up city.

The backend uses a single Open-Meteo forecast request with:

- `current_weather=true`
- `daily=weathercode,temperature_2m_max,temperature_2m_min`
- `timezone=auto`

### Success

HTTP `200`

```json
{
  "city": "Copenhagen",
  "latitude": 55.6761,
  "longitude": 12.5683,
  "temperature_c": 18.4,
  "wind_kmh": 13.2,
  "conditions": "partly cloudy",
  "source": "open-meteo",
  "checked_at": "2026-07-22T10:15:00+00:00",
  "daily_forecast": [
    {
      "date": "2026-07-23",
      "weathercode": 2,
      "conditions": "partly cloudy",
      "temperature_c_max": 21.0,
      "temperature_c_min": 13.0
    },
    {
      "date": "2026-07-24",
      "weathercode": 3,
      "conditions": "overcast",
      "temperature_c_max": 20.0,
      "temperature_c_min": 12.0
    },
    {
      "date": "2026-07-25",
      "weathercode": 61,
      "conditions": "light rain",
      "temperature_c_max": 19.0,
      "temperature_c_min": 11.0
    },
    {
      "date": "2026-07-26",
      "weathercode": 0,
      "conditions": "clear sky",
      "temperature_c_max": 22.0,
      "temperature_c_min": 14.0
    }
  ]
}
```

Notes:

- `daily_forecast` contains exactly the next four local dates starting tomorrow.
- Rows are emitted only when `daily.time`, `daily.weathercode`, `daily.temperature_2m_max`, and `daily.temperature_2m_min` all align to those four dates.
- Unknown forecast weather codes map to `"unknown"`.
- `temperature_c_max` and `temperature_c_min` may be `null` and must pass through unchanged.

### Forecast-only degradation

If current weather is available but a complete four-day forecast cannot be assembled, the endpoint still returns HTTP `200` and keeps the current weather fields.

```json
{
  "city": "Copenhagen",
  "latitude": 55.6761,
  "longitude": 12.5683,
  "temperature_c": 18.4,
  "wind_kmh": 13.2,
  "conditions": "partly cloudy",
  "source": "open-meteo",
  "checked_at": "2026-07-22T10:15:00+00:00",
  "forecast_notice": "Forecast data was available for the city, but a complete four-day local forecast could not be assembled."
}
```

The degraded success shape does not include `daily_forecast`.

### Unknown city

HTTP `400`

```json
{
  "error": "unknown_city",
  "message": "Could not find a city named 'Nowherecityxyz'."
}
```

### Current weather failure

HTTP `400`

```json
{
  "city": "Copenhagen",
  "latitude": 55.6761,
  "longitude": 12.5683,
  "error": "forecast_unavailable",
  "message": "Located the city, but the live forecast service is unreachable."
}
```

## `GET /api/weather/compare?city_a=<city>&city_b=<city>`

Returns a compare payload that keeps each slot's single-city response family intact.
The backend trims both query values before lookup, rejects missing/blank requests,
rejects repeated `city_a` or `city_b` parameters, and rejects duplicate cities
after trimming in a case-insensitive way.

### Success or mixed outcome

HTTP `200`

```json
{
  "cities": [
    {
      "slot": "city_a",
      "query": "Copenhagen",
      "response": {
        "city": "Copenhagen",
        "latitude": 55.6761,
        "longitude": 12.5683,
        "temperature_c": 18.4,
        "wind_kmh": 13.2,
        "conditions": "partly cloudy",
        "source": "open-meteo",
        "checked_at": "2026-07-22T10:15:00+00:00",
        "daily_forecast": [
          {
            "date": "2026-07-23",
            "weathercode": 2,
            "conditions": "partly cloudy",
            "temperature_c_max": 21.0,
            "temperature_c_min": 13.0
          }
        ]
      }
    },
    {
      "slot": "city_b",
      "query": "Oslo",
      "response": {
        "error": "forecast_unavailable",
        "message": "Located the city, but the live forecast service is unreachable."
      }
    }
  ]
}
```

Slot responses reuse the same success and error families as `/api/weather`.
If a slot resolves with a degraded forecast, the slot response includes
`forecast_notice` and omits `daily_forecast`.

### Invalid compare request

HTTP `400`

```json
{
  "error": "invalid_compare_request",
  "message": "Provide two distinct non-empty cities using city_a and city_b."
}
```

The compare endpoint always returns HTTP `200` for valid requests, even when one or
both city lookups degrade or fail. Each `response` item preserves the exact
single-city shape for that city, including `daily_forecast`, `forecast_notice`,
or `error` + `message` as appropriate.
