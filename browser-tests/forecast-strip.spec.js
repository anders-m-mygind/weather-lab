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

function fahrenheit(celsius) {
  return (((celsius * 9) / 5) + 32).toFixed(1);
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

  if (cityA === "Nulltown" && cityB === "Frostholm") {
    const date1 = isoDate(1);
    const date2 = isoDate(2);
    const date3 = isoDate(3);
    const date4 = isoDate(4);
    return {
      status: 200,
      body: {
        cities: [
          {
            slot: "city_a",
            query: "Nulltown",
            response: {
              city: "Nulltown",
              latitude: 55.6761,
              longitude: 12.5683,
              temperature_c: null,
              wind_kmh: 2.1,
              conditions: "mist",
              source: "open-meteo",
              checked_at: "2026-07-22T10:30:00+00:00",
              daily_forecast: [
                {
                  date: date1,
                  weekday_label: weekdayLabel(date1),
                  weathercode: 2,
                  conditions: "cloudy",
                  temperature_c_max: 21.0,
                  temperature_c_min: "",
                },
                {
                  date: date2,
                  weekday_label: weekdayLabel(date2),
                  weathercode: 3,
                  conditions: "overcast",
                  temperature_c_max: undefined,
                  temperature_c_min: 11.0,
                },
                {
                  date: date3,
                  weekday_label: weekdayLabel(date3),
                  weathercode: 61,
                  conditions: "light rain",
                  temperature_c_max: "bad",
                  temperature_c_min: null,
                },
                {
                  date: date4,
                  weekday_label: weekdayLabel(date4),
                  weathercode: 0,
                  conditions: "clear sky",
                  temperature_c_max: 19.0,
                  temperature_c_min: 13.0,
                },
              ],
            },
          },
          {
            slot: "city_b",
            query: "Frostholm",
            response: {
              city: "Frostholm",
              latitude: 55.6761,
              longitude: 12.5683,
              temperature_c: -1.1,
              wind_kmh: 5.4,
              conditions: "snow",
              source: "open-meteo",
              checked_at: "2026-07-22T10:35:00+00:00",
              daily_forecast: [
                {
                  date: date1,
                  weekday_label: weekdayLabel(date1),
                  weathercode: 71,
                  conditions: "snow",
                  temperature_c_max: -1.1,
                  temperature_c_min: -7.2,
                },
                {
                  date: date2,
                  weekday_label: weekdayLabel(date2),
                  weathercode: 71,
                  conditions: "snow showers",
                  temperature_c_max: 0.0,
                  temperature_c_min: -5.5,
                },
                {
                  date: date3,
                  weekday_label: weekdayLabel(date3),
                  weathercode: 3,
                  conditions: "overcast",
                  temperature_c_max: 2.2,
                  temperature_c_min: -4.4,
                },
                {
                  date: date4,
                  weekday_label: weekdayLabel(date4),
                  weathercode: 2,
                  conditions: "partly cloudy",
                  temperature_c_max: 3.3,
                  temperature_c_min: -3.3,
                },
              ],
            },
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

function versionBanner(page) {
  return page.getByTestId("version-banner");
}

function slotPanel(page, slot) {
  return page.locator(`[data-testid="compare-panel"][data-slot="${slot}"]`);
}

test("the static version banner is present in the initial HTML and stays anchored above the hero", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });

  const banner = versionBanner(page);
  const heroHeading = page.getByRole("heading", { name: "See two cities side by side" });

  await expect(banner).toHaveCount(1);
  await expect(banner).toHaveText("WEATHER LAB — EPIC v2");
  await expect(heroHeading).toBeVisible();

  const initialBannerBox = await banner.boundingBox();
  const heroBox = await heroHeading.boundingBox();
  if (!initialBannerBox || !heroBox) {
    throw new Error("Banner or hero heading was not rendered");
  }

  expect(initialBannerBox.y).toBe(0);
  expect(heroBox.y).toBeGreaterThanOrEqual(initialBannerBox.y + initialBannerBox.height);

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

  const scrolledBannerBox = await banner.boundingBox();
  if (!scrolledBannerBox) {
    throw new Error("Banner was not rendered after scroll");
  }

  expect(scrolledBannerBox.y).toBe(0);
  await expect(versionBanner(page)).toHaveCount(1);
});

test("compares two cities through the compare route and trims the request", async ({ page }) => {
  const requests = [];
  await setupCompareRoute(page, requests);
  await page.goto("/");

  await compareCities(page, "  Copenhagen  ", "  Oslo ");

  const panels = page.getByTestId("compare-panel");
  await expect(panels).toHaveCount(2);
  await expect(page.getByTestId("temperature-unit-control")).toHaveCount(2);
  await expect(slotPanel(page, "city_a").getByTestId("temperature-unit-control")).toContainText("Temperature unit");
  await expect(slotPanel(page, "city_a").getByRole("radio", { name: "°C" })).toBeChecked();
  await expect(slotPanel(page, "city_b").getByRole("radio", { name: "°C" })).toBeChecked();
  await expect(slotPanel(page, "city_a")).toContainText("18.4°C");
  await expect(slotPanel(page, "city_b")).toContainText("11.7°C");
  await expect(slotPanel(page, "city_a")).toContainText("High 21.0°C");
  await expect(slotPanel(page, "city_a")).toContainText("Low 13.0°C");
  await expect(slotPanel(page, "city_b")).toContainText("High 16.0°C");
  await expect(slotPanel(page, "city_b")).toContainText("Low 9.0°C");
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

test("temperature unit toggles convert raw Celsius in both panels without refetching and persist across compares", async ({ page }) => {
  const requests = [];
  await setupCompareRoute(page, requests);
  await page.goto("/");

  await compareCities(page, "Copenhagen", "Oslo");
  await expect(slotPanel(page, "city_a").getByRole("radio", { name: "°C" })).toBeChecked();
  await expect(slotPanel(page, "city_b").getByRole("radio", { name: "°C" })).toBeChecked();

  await slotPanel(page, "city_a").getByRole("radio", { name: "°F" }).check();

  await expect(slotPanel(page, "city_a").getByRole("radio", { name: "°F" })).toBeChecked();
  await expect(slotPanel(page, "city_b").getByRole("radio", { name: "°F" })).toBeChecked();
  await expect(slotPanel(page, "city_a")).toContainText(`65.1°F`);
  await expect(slotPanel(page, "city_b")).toContainText(`53.1°F`);
  await expect(slotPanel(page, "city_a")).toContainText(`High 69.8°F`);
  await expect(slotPanel(page, "city_a")).toContainText(`Low 55.4°F`);
  await expect(slotPanel(page, "city_b")).toContainText(`High 60.8°F`);
  await expect(slotPanel(page, "city_b")).toContainText(`Low 48.2°F`);
  expect(requests).toHaveLength(1);

  await compareCities(page, "Copenhagen", "Aarhus");
  await expect(slotPanel(page, "city_a").getByRole("radio", { name: "°F" })).toBeChecked();
  await expect(slotPanel(page, "city_b").getByTestId("forecast-unavailable")).toHaveCount(1);
  await expect(slotPanel(page, "city_b")).toContainText("62.8°F");
  await expect(slotPanel(page, "city_b").getByTestId("forecast-tile")).toHaveCount(0);
  await expect(page.getByTestId("temperature-unit-control")).toHaveCount(2);

  await page.reload();
  await page.goto("/");
  await compareCities(page, "Copenhagen", "Oslo");
  await expect(slotPanel(page, "city_a").getByRole("radio", { name: "°C" })).toBeChecked();
  await expect(slotPanel(page, "city_a")).toContainText("18.4°C");
  await expect(slotPanel(page, "city_b")).toContainText("11.7°C");
  expect(requests.filter((entry) => entry.kind === "compare")).toHaveLength(3);
  expect(requests.some((entry) => entry.kind === "legacy")).toBe(false);
});

test("temperature unit controls support tab focus, arrow-key selection, and group semantics", async ({ page }) => {
  const requests = [];
  await setupCompareRoute(page, requests);
  await page.goto("/");

  await compareCities(page, "Copenhagen", "Oslo");
  await expect(page.getByRole("group", { name: "Temperature unit" })).toHaveCount(2);

  await page.keyboard.press("Tab");
  await expect(slotPanel(page, "city_a").getByRole("radio", { name: "°C" })).toBeFocused();

  await page.keyboard.press("ArrowRight");
  await expect(slotPanel(page, "city_a").getByRole("radio", { name: "°F" })).toBeChecked();
  await expect(slotPanel(page, "city_b").getByRole("radio", { name: "°F" })).toBeChecked();
  await expect(slotPanel(page, "city_a")).toContainText("65.1°F");
  expect(requests).toHaveLength(1);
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
  await expect(slotPanel(page, "city_a").getByTestId("temperature-unit-control")).toHaveCount(1);
  await expect(slotPanel(page, "city_b").getByTestId("temperature-unit-control")).toHaveCount(0);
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
  await expect(slotPanel(page, "city_a").getByTestId("temperature-unit-control")).toHaveCount(1);
  await expect(slotPanel(page, "city_b").getByTestId("temperature-unit-control")).toHaveCount(1);
  await expect(slotPanel(page, "city_b").getByTestId("forecast-unavailable")).toHaveCount(1);
  await expect(slotPanel(page, "city_b")).toContainText("Forecast unavailable");
  await expect(slotPanel(page, "city_b")).toContainText(
    "Forecast data was available for the city, but a complete four-day local forecast could not be assembled."
  );
  await expect(slotPanel(page, "city_b")).toContainText("17.1°C");
  await slotPanel(page, "city_b").getByRole("radio", { name: "°F" }).check();
  await expect(slotPanel(page, "city_b")).toContainText("62.8°F");
  expect(requests).toHaveLength(1);
});

test("compare renders a forecast-unavailable error in one slot and does not confuse it with forecast notice", async ({ page }) => {
  const requests = [];
  await setupCompareRoute(page, requests);
  await page.goto("/");

  await compareCities(page, "Copenhagen", "Reykjavik");
  await expect(page.getByTestId("compare-panel")).toHaveCount(2);

  await expect(slotPanel(page, "city_a").getByTestId("forecast-tile")).toHaveCount(4);
  await expect(slotPanel(page, "city_b").getByTestId("slot-error")).toHaveCount(1);
  await expect(slotPanel(page, "city_a").getByTestId("temperature-unit-control")).toHaveCount(1);
  await expect(slotPanel(page, "city_b").getByTestId("temperature-unit-control")).toHaveCount(0);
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

test("invalid temperature data renders n/a while valid negative values still convert", async ({ page }) => {
  const requests = [];
  await setupCompareRoute(page, requests);
  await page.goto("/");

  await compareCities(page, "Nulltown", "Frostholm");
  await expect(page.getByTestId("compare-panel")).toHaveCount(2);
  await expect(slotPanel(page, "city_a")).toContainText("n/a");
  await expect(slotPanel(page, "city_a")).toContainText("High 21.0°C");
  await expect(slotPanel(page, "city_a")).toContainText("Low n/a");
  await expect(slotPanel(page, "city_a")).toContainText("High n/a");
  await expect(slotPanel(page, "city_b")).toContainText("-1.1°C");

  await slotPanel(page, "city_a").getByRole("radio", { name: "°F" }).check();

  await expect(slotPanel(page, "city_a")).toContainText("n/a");
  await expect(slotPanel(page, "city_a")).toContainText("High 69.8°F");
  await expect(slotPanel(page, "city_a")).toContainText("Low n/a");
  await expect(slotPanel(page, "city_a")).toContainText("High n/a");
  await expect(slotPanel(page, "city_b")).toContainText(`30.0°F`);
  await expect(slotPanel(page, "city_b")).toContainText(`High 30.0°F`);
  await expect(slotPanel(page, "city_b")).toContainText(`Low 19.0°F`);
  expect(requests).toHaveLength(1);
  expect(requests[0].kind).toBe("compare");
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

  await expect(versionBanner(page)).toHaveCount(1);
  await expect(versionBanner(page)).toHaveText("WEATHER LAB — EPIC v2");

  await compareCities(page, "Copenhagen", "Oslo");

  const overflow = await page.evaluate(() => {
    const width = window.innerWidth;
    const doc = document.documentElement;
    const body = document.body;
    return Math.max(doc.scrollWidth, body.scrollWidth) <= width;
  });

  expect(overflow).toBe(true);
  const bannerBox = await versionBanner(page).boundingBox();
  if (!bannerBox) {
    throw new Error("Banner was not rendered on mobile");
  }
  expect(bannerBox.y).toBe(0);
  await expect(page.getByTestId("temperature-unit-control")).toHaveCount(2);
  const firstBox = await slotPanel(page, "city_a").getByTestId("temperature-unit-control").boundingBox();
  const secondBox = await slotPanel(page, "city_b").getByTestId("temperature-unit-control").boundingBox();
  if (!firstBox || !secondBox) {
    throw new Error("Temperature unit controls were not laid out on mobile");
  }
  expect(firstBox.x + firstBox.width).toBeLessThanOrEqual(360);
  expect(secondBox.x + secondBox.width).toBeLessThanOrEqual(360);

  await slotPanel(page, "city_a").getByRole("radio", { name: "°F" }).click();
  await expect(slotPanel(page, "city_a")).toContainText("65.1°F");
  await expect(slotPanel(page, "city_b")).toContainText("53.1°F");
  expect(requests).toHaveLength(1);
});
