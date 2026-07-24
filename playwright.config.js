const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "./browser-tests",
  timeout: 30_000,
  expect: {
    timeout: 5_000,
  },
  use: {
    baseURL: "http://127.0.0.1:8080",
    trace: "on-first-retry",
  },
  webServer: {
    command: "PYTHONPATH=. python3 app.py",
    url: "http://127.0.0.1:8080",
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
