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

function errorPayload(city, error = "unknown_city", message = `Could not find a city named '${city}'.`) {
  return {
    error,
    message,
  };
}

function comparePayload(first, second) {
  return {
    cities: [
      {
        slot: "city_a",
        query: first.query,
        response: first.response,
      },
      {
        slot: "city_b",
        query: second.query,
        response: second.response,
      },
    ],
  };
}

function routeForComparison(cityA, cityB) {
  if (cityA === "Copenhagen" && cityB === "Oslo") {
    return {
      status: 200,
      body: comparePayload(
        { query: "Copenhagen", response: successPayload("Copenhagen") },
        {
          query: "Oslo",
          response: successPayload("Oslo", {
            temperature_c: 11.7,
            conditions: "light rain",
            checked_at: "2026-07-22T10:25:00+00:00",
            daily_forecast: forecastRows({
              conditions: ["light rain", "overcast", "clear sky", "partly cloudy"],
              high: [16, 15, 18, 19],
              low: [9, 8, 10, 11],
            }),
          }),
        }
      ),
    };
  }

  if (cityA === "Copenhagen" && cityB === "Aarhus") {
    return {
      status: 200,
      body: comparePayload(
        { query: "Copenhagen", response: successPayload("Copenhagen") },
        { query: "Aarhus", response: partialPayload("Aarhus") }
      ),
    };
  }

  if (cityA === "Copenhagen" && cityB === "Atlantis") {
    return {
      status: 200,
      body: comparePayload(
        { query: "Copenhagen", response: successPayload("Copenhagen") },
        { query: "Atlantis", response: errorPayload("Atlantis") }
      ),
    };
  }

  if (cityA === "Tokyo" && cityB === "Paris") {
    return {
      status: 200,
      body: comparePayload(
        { query: "Tokyo", response: successPayload("Tokyo", { temperature_c: 27.4 }) },
        { query: "Paris", response: successPayload("Paris", { temperature_c: 24.1 }) }
      ),
    };
  }

  if (cityA === "Dublin" && cityB === "Reykjavik") {
    return {
      status: 400,
      body: {
        error: "invalid_compare_request",
        message: "Provide two distinct non-empty cities using city_a and city_b.",
      },
    };
  }

  return {
    status: 400,
    body: {
      error: "invalid_compare_request",
      message: "Provide two distinct non-empty cities using city_a and city_b.",
    },
  };
}

async function compareCities(page, cityA, cityB) {
  await page.getByLabel("First city").fill(cityA);
  await page.getByLabel("Second city").fill(cityB);
  await page.getByRole("button", { name: "Compare cities" }).click();
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/weather/compare**", async (route) => {
    const url = new URL(route.request().url());
    const cityA = url.searchParams.get("city_a") || "";
    const cityB = url.searchParams.get("city_b") || "";
    const response = routeForComparison(cityA, cityB);
    await route.fulfill({
      status: response.status,
      contentType: "application/json; charset=utf-8",
      body: JSON.stringify(response.body),
    });
  });

  await page.goto("/");
});

test("renders two compare panels in submitted order", async ({ page }) => {
  await compareCities(page, "Copenhagen", "Oslo");

  const panels = page.getByTestId("compare-panel");
  await expect(panels).toHaveCount(2);

  const firstPanel = panels.nth(0);
  const secondPanel = panels.nth(1);

  await expect(firstPanel).toContainText("First city");
  await expect(firstPanel).toContainText("Copenhagen");
  await expect(firstPanel.getByTestId("current-weather-card")).toContainText("18.4°");
  await expect(firstPanel.getByTestId("forecast-tile")).toHaveCount(4);

  await expect(secondPanel).toContainText("Second city");
  await expect(secondPanel).toContainText("Oslo");
  await expect(secondPanel.getByTestId("current-weather-card")).toContainText("11.7°");
  await expect(secondPanel.getByTestId("forecast-tile")).toHaveCount(4);
});

test("renders degraded-success and inline error states independently", async ({ page }) => {
  await compareCities(page, "Copenhagen", "Aarhus");

  const panels = page.getByTestId("compare-panel");
  await expect(panels).toHaveCount(2);

  const firstPanel = panels.nth(0);
  const secondPanel = panels.nth(1);

  await expect(firstPanel.getByTestId("current-weather-card")).toContainText("Copenhagen");
  await expect(firstPanel.getByTestId("forecast-tile")).toHaveCount(4);

  await expect(secondPanel).toContainText("Forecast unavailable");
  await expect(secondPanel).toContainText(
    "Forecast data was available for the city, but a complete four-day local forecast could not be assembled."
  );
  await expect(secondPanel.getByTestId("forecast-tile")).toHaveCount(0);
});

test("inline errors do not disturb the other panel", async ({ page }) => {
  await compareCities(page, "Copenhagen", "Atlantis");

  const panels = page.getByTestId("compare-panel");
  await expect(panels).toHaveCount(2);

  const firstPanel = panels.nth(0);
  const secondPanel = panels.nth(1);

  await expect(firstPanel.getByTestId("current-weather-card")).toContainText("Copenhagen");
  await expect(firstPanel.getByTestId("forecast-tile")).toHaveCount(4);

  await expect(secondPanel).toContainText("Second city lookup failed");
  await expect(secondPanel).toContainText("Could not find a city named 'Atlantis'.");
  await expect(secondPanel.getByTestId("current-weather-card")).toHaveCount(0);
  await expect(secondPanel.getByTestId("forecast-tile")).toHaveCount(0);
});

test("second compare replaces the prior panels atomically", async ({ page }) => {
  await compareCities(page, "Copenhagen", "Oslo");
  await expect(page.getByTestId("compare-panel")).toHaveCount(2);

  await compareCities(page, "Tokyo", "Paris");

  const out = page.locator("#out");
  await expect(out).toContainText("Tokyo");
  await expect(out).toContainText("Paris");
  await expect(out).not.toContainText("Copenhagen");
  await expect(out).not.toContainText("Oslo");
  await expect(out).not.toContainText("Forecast unavailable");
  await expect(out.getByTestId("compare-panel")).toHaveCount(2);
});

test("blank and duplicate cities fail client-side without a compare request", async ({ page }) => {
  let compareRequestCount = 0;
  await page.unroute("**/api/weather/compare**");
  await page.route("**/api/weather/compare**", async (route) => {
    compareRequestCount += 1;
    await route.fulfill({
      status: 500,
      contentType: "application/json; charset=utf-8",
      body: JSON.stringify({ error: "unexpected_request" }),
    });
  });

  await page.getByRole("button", { name: "Compare cities" }).click();
  await expect(page.getByText("Enter both city names before comparing.")).toBeVisible();
  expect(compareRequestCount).toBe(0);

  await page.getByLabel("First city").fill("Copenhagen");
  await page.getByLabel("Second city").fill("Copenhagen");
  await page.getByRole("button", { name: "Compare cities" }).click();
  await expect(page.getByText("Choose two different cities.")).toBeVisible();
  expect(compareRequestCount).toBe(0);
});

test("invalid_compare_request renders a page-level error message", async ({ page }) => {
  await compareCities(page, "Dublin", "Reykjavik");

  await expect(page.getByText("Provide two distinct non-empty cities using city_a and city_b.")).toBeVisible();
  await expect(page.getByTestId("compare-panel")).toHaveCount(0);
});

test("mobile viewport 360x800 stacks without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await compareCities(page, "Copenhagen", "Oslo");

  const overflow = await page.evaluate(() => {
    const width = window.innerWidth;
    const doc = document.documentElement;
    const body = document.body;
    return Math.max(doc.scrollWidth, body.scrollWidth) <= width;
  });

  expect(overflow).toBe(true);

  const panels = page.getByTestId("compare-panel");
  await expect(panels).toHaveCount(2);

  const firstBox = await panels.nth(0).boundingBox();
  const secondBox = await panels.nth(1).boundingBox();
  expect(firstBox && secondBox).not.toBeNull();
  expect(secondBox.y).toBeGreaterThan(firstBox.y);
});
