import fs from "fs";
import { defineConfig } from "@playwright/test";

const systemChromePath = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const hasSystemChrome = fs.existsSync(systemChromePath);

export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3000",
    headless: true,
    trace: "retain-on-failure",
    ...(hasSystemChrome ? { launchOptions: { executablePath: systemChromePath } } : {}),
  },
  webServer: {
    command: "node e2e/start-e2e-stack.mjs",
    url: "http://localhost:3000/login",
    timeout: 150_000,
    reuseExistingServer: false,
    stdout: "pipe",
    stderr: "pipe",
  },
});
