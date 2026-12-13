import { expect, test } from "@playwright/test";

test("crypto markets show USD quotes and switch daily charts", async ({page}) => {
  test.skip(!process.env.TRADEVELOCITY_WEB_DIR, "Requires the Next.js trading workspace");
  await page.setViewportSize({width: 390, height: 844});
  await page.route("**/api/auth/status", route => route.fulfill({json: {
    required: true, mode: "accounts", authenticated: true,
    trader: {username: "crypto-test", workspace_id: "crypto-test", tutorial_seen: true},
  }}));
  const quote = {source: "Kraken", as_of: "2026-12-13T10:00:00Z", stale: false};
  await page.route("**/api/crypto", route => route.fulfill({json: {...quote, data: [
    {symbol: "BTC", name: "Bitcoin", price: 85000, day_change: 2, volume: 2400, lot_size: "0.001"},
    {symbol: "ETH", name: "Ethereum", price: 3000, day_change: -1, volume: 3200, lot_size: "0.01"},
  ]}}));
  await page.route(/\/api\/paper\?symbol=CRYPTO-/, route => route.fulfill({json: {
    orders: [], trader_orders: [], trades: [],
    book: {bids: [{price: "7500", quantity: 5}], asks: [{price: "7600", quantity: 5}]},
  }}));
  await page.route("**/api/crypto/*", route => route.fulfill({json: {...quote, data: [
    {date: "2026-12-11", open: 2000, high: 2100, low: 1900, close: 2050, volume: 600},
    {date: "2026-12-12", open: 2050, high: 2300, low: 2000, close: 2200, volume: 700},
  ]}}));
  await page.goto("/app?view=crypto");
  await expect(page.getByRole("heading", {name: "Crypto Markets"})).toBeVisible();
  await expect(page.getByText("$85,000.00", {exact: true})).toBeVisible();
  await expect(page.getByRole("img", {name: "BTC historical price and volume chart"}).locator("canvas").first()).toBeVisible();
  await page.getByRole("button", {name: "Buy BTC", exact: true}).click();
  await expect(page.getByText("1 lot = 0.001 BTC. All order prices are in virtual INR per lot.")).toBeVisible();
  await page.getByLabel("Lots", {exact: true}).fill("2");
  await page.getByRole("button", {name: /Use best ask/}).click();
  await page.getByRole("button", {name: "Review buy", exact: true}).click();
  await expect(page.getByText(/BUY 2 lots of BTC at a limit of/)).toBeVisible();
  await page.getByRole("button", {name: "ETH Ethereum"}).click();
  await expect(page.getByRole("img", {name: "ETH historical price and volume chart"}).locator("canvas").first()).toBeVisible();
  await expect(page.getByLabel("ETH daily prices")).toContainText("$2,200.00");
  await page.getByRole("button", {name: "Sell ETH", exact: true}).click();
  await expect(page.getByRole("button", {name: "Review sell", exact: true})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
