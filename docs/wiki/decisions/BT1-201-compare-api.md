# BT1-201: Dual-city compare API

## Status

Accepted

## Context

The service already exposes `GET /api/weather?city=<city>` for a single city.
BT1-201 adds a side-by-side compare endpoint without changing the existing single-
city contract.

The compare route needs to support mixed outcomes cleanly:

- success + success
- success + forecast notice
- success + unknown city
- success + forecast unavailable
- unknown city + forecast unavailable

The story contract also pins strict compare validation and requires unrelated
query params to be ignored.

## Decision

Add `GET /api/weather/compare?city_a=<city>&city_b=<city>` as an additive
endpoint.

Validation rules:

- `city_a` and `city_b` are both required after trim.
- `city_a` and `city_b` must be distinct after trim, case-insensitively.
- Repeated `city_a` or repeated `city_b` params are invalid.
- Extra unrelated query params are ignored.

Response rules:

- Invalid compare requests return HTTP `400` with the pinned
  `invalid_compare_request` body.
- Valid compare requests always return HTTP `200`.
- Each slot returns the exact existing single-city response family for that city.

## Consequences

- Clients can compare two cities in one request without changing the single-city
  endpoint.
- Mixed results stay independent per slot, so one city failing does not turn the
  whole compare request into an error.
- The compare endpoint is intentionally strict about request shape, which keeps
  the contract deterministic for both implementation and review.
