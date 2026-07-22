const { expect, test } = require("@playwright/test");

function isoDate(offsetDays) {
  const date = new Date(Date.UTC(2026, 6, 22 + offsetDays));
  return date.toISOString().slice(0, 10);
}

function weekdayLabel(dateText) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    timeZone: "UTC",
  }).format(new Date(`${dateText}T00:00:00Z`));
}

function forecastRows({
  startOffset = 1,
  conditions = ["partly cloudy", "overcast", "light rain", "clear sky"],
  high = [21, 20, 19, 22],
  low = [13, 12, 11, 14],
} = {}) {
  return conditions.map((condition, index) => {
    const date = isoDate(startOffset + index);
    return {
      date,
      weekday_label: weekdayLabel(date),
      weathercode: index === 2 ? 61 : index === 3 ? 0 : index === 1 ? 3 : 2,
      conditions: condition,
      temperature_c_max: high[index],
      temperature_c_min: low[index],
    };
  });
}

function successPayload(city, overrides = {}) {
  return {
    city,
    latitude: 55.6761,
    longitude: 12.5683,
    temperature_c: overrides.temperature_c ?? 18.4,
    wind_kmh: overrides.wind_kmh ?? 13.2,
    conditions: overrides.conditions ?? "partly cloudy",
    source: "open-meteo",
    checked_at: overrides.checked_at ?? "2026-07-22T10:15:00+00:00",
    daily_forecast: overrides.daily_forecast ?? forecastRows(),
  };
}

function partialPayload(city) {
  return {
    city,
    latitude: 55.6761,
    longitude: 12.5683,
    temperature_c: 17.1,
    wind_kmh: 8.5,
    conditions: "light rain",
    source: "open-meteo",
    checked_at: "2026-07-22T10:20:00+00:00",
    forecast_notice:
      "Forecast data was available for the city, but a complete four-day local forecast could not be assembled.",
  };
}

function unknownCityPayload(city) {
  return {
    error: "unknown_city",
    message: `Could not find a city named '${city}'.`,
  };
}

function routeForCity(city) {
  if (city === "Copenhagen") {
    return { status: 200, body: successPayload("Copenhagen") };
  }
  if (city === "Oslo") {
    return {
      status: 200,
      body: successPayload("Oslo", {
        temperature_c: 11.7,
        conditions: "light rain",
        checked_at: "2026-07-22T10:25:00+00:00",
        daily_forecast: forecastRows({
          conditions: ["light rain", "overcast", "clear sky", "partly cloudy"],
          high: [16, 15, 18, 19],
          low: [9, 8, 10, 11],
        }),
      }),
    };
  }
  if (city === "Aarhus") {
    return { status: 200, body: partialPayload("Aarhus") };
  }
  return { status: 400, body: unknownCityPayload(city) };
}

async function lookup(page, city) {
  await page.getByLabel("City").fill(city);
  await page.getByRole("button", { name: "Look up weather" }).click();
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/weather**", async (route) => {
    const url = new URL(route.request().url());
    const city = url.searchParams.get("city") || "";
    const response = routeForCity(city);
    await route.fulfill({
      status: response.status,
      contentType: "application/json; charset=utf-8",
      body: JSON.stringify(response.body),
    });
  });

  await page.goto("/");
});

test("renders the current card and four forecast tiles", async ({ page }) => {
  await lookup(page, "Copenhagen");

  const currentCard = page.getByTestId("current-weather-card");
  await expect(currentCard).toContainText("Copenhagen");
  await expect(currentCard).toContainText("18.4°");
  await expect(currentCard).toContainText("partly cloudy");

  const tiles = page.getByTestId("forecast-tile");
  await expect(tiles).toHaveCount(4);

  const expectedRows = forecastRows();
  for (let index = 0; index < expectedRows.length; index += 1) {
    const row = expectedRows[index];
    const tile = tiles.nth(index);
    await expect(tile).toContainText(row.weekday_label);
    await expect(tile).toContainText(row.date);
    await expect(tile).toContainText(row.conditions);
    await expect(tile).toContainText(`High ${row.temperature_c_max}°C`);
    await expect(tile).toContainText(`Low ${row.temperature_c_min}°C`);
  }
});

test("second lookup replaces the prior forecast and current card", async ({ page }) => {
  await lookup(page, "Copenhagen");
  await expect(page.getByTestId("forecast-tile")).toHaveCount(4);

  await lookup(page, "Oslo");

  const currentCard = page.getByTestId("current-weather-card");
  await expect(currentCard).toContainText("Oslo");
  await expect(currentCard).toContainText("11.7°");
  await expect(currentCard).toContainText("light rain");
  await expect(page.getByTestId("forecast-tile")).toHaveCount(4);
  await expect(page.getByText("Copenhagen")).toHaveCount(0);
});

test("unknown city after success clears stale content", async ({ page }) => {
  await lookup(page, "Copenhagen");
  await expect(page.getByTestId("forecast-tile")).toHaveCount(4);

  await lookup(page, "Atlantis");

  const errorState = page.getByTestId("error-state");
  await expect(errorState).toContainText("City lookup failed");
  await expect(errorState).toContainText("Could not find a city named 'Atlantis'.");
  await expect(page.getByTestId("current-weather-card")).toHaveCount(0);
  await expect(page.getByTestId("forecast-tile")).toHaveCount(0);
});

test("forecast partial after success shows a notice and no stale tiles", async ({ page }) => {
  await lookup(page, "Copenhagen");
  await expect(page.getByTestId("forecast-tile")).toHaveCount(4);

  await lookup(page, "Aarhus");

  const currentCard = page.getByTestId("current-weather-card");
  await expect(currentCard).toContainText("Aarhus");
  await expect(page.getByTestId("forecast-unavailable")).toContainText("Forecast unavailable");
  await expect(page.getByTestId("forecast-unavailable")).toContainText(
    "Forecast data was available for the city, but a complete four-day local forecast could not be assembled."
  );
  await expect(page.getByTestId("forecast-tile")).toHaveCount(0);
});

test("mobile viewport 360x800 has no horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await lookup(page, "Copenhagen");

  const overflow = await page.evaluate(() => {
    const width = window.innerWidth;
    const doc = document.documentElement;
    const body = document.body;
    return Math.max(doc.scrollWidth, body.scrollWidth) <= width;
  });

  expect(overflow).toBe(true);
});
