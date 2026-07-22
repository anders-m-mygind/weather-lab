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

function forecastNoticePayload(city) {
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

function forecastUnavailablePayload(city) {
  return {
    city,
    latitude: 55.6761,
    longitude: 12.5683,
    error: "forecast_unavailable",
    message: "Located the city, but the live forecast service is unreachable.",
  };
}

function invalidComparePayload() {
  return {
    error: "invalid_compare_request",
    message: "Provide two distinct non-empty cities using city_a and city_b.",
  };
}

function compareResponse(cityA, cityB) {
  if (!cityA || !cityB || cityA.toLowerCase() === cityB.toLowerCase()) {
    return { status: 400, body: invalidComparePayload() };
  }

  if (cityA === "Copenhagen" && cityB === "Oslo") {
    return {
      status: 200,
      body: {
        cities: [
          {
            slot: "city_a",
            query: "Copenhagen",
            response: successPayload("Copenhagen", {
              checked_at: "2026-07-22T10:15:00+00:00",
            }),
          },
          {
            slot: "city_b",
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
          },
        ],
      },
    };
  }

  if (cityA === "Copenhagen" && cityB === "Atlantis") {
    return {
      status: 200,
      body: {
        cities: [
          {
            slot: "city_a",
            query: "Copenhagen",
            response: successPayload("Copenhagen"),
          },
          {
            slot: "city_b",
            query: "Atlantis",
            response: unknownCityPayload("Atlantis"),
          },
        ],
      },
    };
  }

  if (cityA === "Copenhagen" && cityB === "Aarhus") {
    return {
      status: 200,
      body: {
        cities: [
          {
            slot: "city_a",
            query: "Copenhagen",
            response: successPayload("Copenhagen"),
          },
          {
            slot: "city_b",
            query: "Aarhus",
            response: forecastNoticePayload("Aarhus"),
          },
        ],
      },
    };
  }

  if (cityA === "Copenhagen" && cityB === "Reykjavik") {
    return {
      status: 200,
      body: {
        cities: [
          {
            slot: "city_a",
            query: "Copenhagen",
            response: successPayload("Copenhagen"),
          },
          {
            slot: "city_b",
            query: "Reykjavik",
            response: forecastUnavailablePayload("Reykjavik"),
          },
        ],
      },
    };
  }

  if (cityA === "Atlantis" && cityB === "Nowherecityxyz") {
    return {
      status: 200,
      body: {
        cities: [
          {
            slot: "city_a",
            query: "Atlantis",
            response: unknownCityPayload("Atlantis"),
          },
          {
            slot: "city_b",
            query: "Nowherecityxyz",
            response: unknownCityPayload("Nowherecityxyz"),
          },
        ],
      },
    };
  }

  return {
    status: 200,
    body: {
      cities: [
        {
          slot: "city_a",
          query: cityA,
          response: successPayload(cityA),
        },
        {
          slot: "city_b",
          query: cityB,
          response: successPayload(cityB),
        },
      ],
    },
  };
}

async function setupCompareRoute(page, requests) {
  await page.route("**/api/weather**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/weather/compare") {
      const cityA = (url.searchParams.get("city_a") || "").trim();
      const cityB = (url.searchParams.get("city_b") || "").trim();
      const response = compareResponse(cityA, cityB);
      requests.push({
        kind: "compare",
        url: route.request().url(),
        cityA,
        cityB,
      });
      await route.fulfill({
        status: response.status,
        contentType: "application/json; charset=utf-8",
        body: JSON.stringify(response.body),
      });
      return;
    }

    requests.push({
      kind: "legacy",
      url: route.request().url(),
    });
    await route.fulfill({
      status: 200,
      contentType: "application/json; charset=utf-8",
      body: JSON.stringify(successPayload("Legacy route")),
    });
  });
}

async function compareCities(page, cityA, cityB) {
  await page.getByLabel("First city").fill(cityA);
  await page.getByLabel("Second city").fill(cityB);
  await page.getByRole("button", { name: "Compare cities" }).click();
}

function slotPanel(page, slot) {
  return page.locator(`[data-testid="compare-panel"][data-slot="${slot}"]`);
}

test("compares two cities through the compare route and trims the request", async ({ page }) => {
  const requests = [];
  await setupCompareRoute(page, requests);
  await page.goto("/");

  await compareCities(page, "  Copenhagen  ", "  Oslo ");

  const panels = page.getByTestId("compare-panel");
  await expect(panels).toHaveCount(2);
  await expect(slotPanel(page, "city_a")).toContainText("Copenhagen");
  await expect(slotPanel(page, "city_b")).toContainText("Oslo");
  await expect(slotPanel(page, "city_a").getByTestId("forecast-tile")).toHaveCount(4);
  await expect(slotPanel(page, "city_b").getByTestId("forecast-tile")).toHaveCount(4);

  expect(requests).toHaveLength(1);
  expect(requests[0].kind).toBe("compare");
  expect(requests[0].cityA).toBe("Copenhagen");
  expect(requests[0].cityB).toBe("Oslo");
  expect(new URL(requests[0].url).pathname).toBe("/api/weather/compare");
  expect(new URL(requests[0].url).searchParams.get("city_a")).toBe("Copenhagen");
  expect(new URL(requests[0].url).searchParams.get("city_b")).toBe("Oslo");
  expect(requests.some((entry) => entry.kind === "legacy")).toBe(false);
});

test("second compare replaces stale panels and can show a mixed success and unknown-city outcome", async ({ page }) => {
  const requests = [];
  await setupCompareRoute(page, requests);
  await page.goto("/");

  await compareCities(page, "Copenhagen", "Oslo");
  await expect(page.getByTestId("compare-panel")).toHaveCount(2);

  await compareCities(page, "Copenhagen", "Atlantis");

  const panels = page.getByTestId("compare-panel");
  await expect(panels).toHaveCount(2);
  await expect(slotPanel(page, "city_a")).toContainText("Copenhagen");
  await expect(slotPanel(page, "city_b")).toContainText("Atlantis");
  await expect(slotPanel(page, "city_b").getByTestId("slot-error")).toHaveCount(1);
  await expect(page.getByText("Oslo")).toHaveCount(0);
  await expect(page.getByTestId("forecast-tile")).toHaveCount(4);
});

test("compare renders a forecast notice in one slot and keeps the notice panel separate from errors", async ({ page }) => {
  const requests = [];
  await setupCompareRoute(page, requests);
  await page.goto("/");

  await compareCities(page, "Copenhagen", "Aarhus");
  await expect(page.getByTestId("compare-panel")).toHaveCount(2);

  await expect(slotPanel(page, "city_a").getByTestId("forecast-tile")).toHaveCount(4);
  await expect(slotPanel(page, "city_b").getByTestId("forecast-unavailable")).toHaveCount(1);
  await expect(slotPanel(page, "city_b")).toContainText("Forecast unavailable");
  await expect(slotPanel(page, "city_b")).toContainText(
    "Forecast data was available for the city, but a complete four-day local forecast could not be assembled."
  );
});

test("compare renders a forecast-unavailable error in one slot and does not confuse it with forecast notice", async ({ page }) => {
  const requests = [];
  await setupCompareRoute(page, requests);
  await page.goto("/");

  await compareCities(page, "Copenhagen", "Reykjavik");
  await expect(page.getByTestId("compare-panel")).toHaveCount(2);

  await expect(slotPanel(page, "city_a").getByTestId("forecast-tile")).toHaveCount(4);
  await expect(slotPanel(page, "city_b").getByTestId("slot-error")).toHaveCount(1);
  await expect(slotPanel(page, "city_b")).toContainText("Second city lookup failed");
  await expect(slotPanel(page, "city_b")).toContainText(
    "Located the city, but the live forecast service is unreachable."
  );
  await expect(slotPanel(page, "city_b").getByTestId("forecast-unavailable")).toHaveCount(0);
  await expect(page.getByTestId("compare-panel").nth(1)).toHaveAttribute("data-state", "error");
});

test("compare renders both errors independently when the server returns HTTP 200", async ({ page }) => {
  const requests = [];
  await setupCompareRoute(page, requests);
  await page.goto("/");

  await compareCities(page, "Atlantis", "Nowherecityxyz");
  await expect(page.getByTestId("compare-panel")).toHaveCount(2);
  await expect(page.getByTestId("slot-error")).toHaveCount(2);
  await expect(page.getByTestId("current-weather-card")).toHaveCount(0);
  await expect(slotPanel(page, "city_a")).toContainText("Atlantis");
  await expect(slotPanel(page, "city_b")).toContainText("Nowherecityxyz");
});

test("invalid compare submissions are blocked on the client without a network request", async ({ page }) => {
  const requests = [];
  await setupCompareRoute(page, requests);
  await page.goto("/");

  await compareCities(page, "Copenhagen", "copenhagen");

  await expect(page.locator("#form-status")).toContainText("Choose two different cities.");
  await expect(page.getByTestId("compare-panel")).toHaveCount(0);
  expect(requests).toHaveLength(0);
});

test("the compare endpoint still returns HTTP 400 for invalid requests", async ({ page }) => {
  const requests = [];
  await setupCompareRoute(page, requests);
  await page.goto("/");

  const result = await page.evaluate(async () => {
    const response = await fetch("/api/weather/compare?city_a=Copenhagen&city_b=copenhagen");
    return { status: response.status, body: await response.json() };
  });

  expect(result.status).toBe(400);
  expect(result.body.error).toBe("invalid_compare_request");
  expect(requests).toHaveLength(1);
});

test("mobile viewport 360x800 stays stacked without horizontal overflow", async ({ page }) => {
  const requests = [];
  await setupCompareRoute(page, requests);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");

  await compareCities(page, "Copenhagen", "Oslo");

  const overflow = await page.evaluate(() => {
    const width = window.innerWidth;
    const doc = document.documentElement;
    const body = document.body;
    return Math.max(doc.scrollWidth, body.scrollWidth) <= width;
  });

  expect(overflow).toBe(true);
});
