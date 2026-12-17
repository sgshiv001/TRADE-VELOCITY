import { expect, test, type Page } from "@playwright/test";

test.skip(!process.env.TRADEVELOCITY_WEB_DIR, "Requires the Next.js trading workspace");
test.use({isMobile: true, hasTouch: true});

async function signedIn(page: Page) {
  await page.setViewportSize({width: 320, height: 670});
  await page.route("**/api/auth/status", route => route.fulfill({json: {
    required: true, mode: "accounts", authenticated: true,
    trader: {username: "paper_trader", workspace_id: "mobile-trader", tutorial_seen: true},
  }}));
}

test("mobile workspace keeps Buy and Sell reachable and preserves the active order draft", async ({page}) => {
  await signedIn(page);
  await page.route("**/api/quote/RELIANCE", route => route.fulfill({json: {
    symbol: "RELIANCE", kind: "intraday", price: 100, source: "Test provider",
    as_of: "2024-01-02T12:00:00+05:30", simulation_supported: false,
  }}));
  await page.route("**/api/paper?symbol=RELIANCE", route => route.fulfill({json: {
    orders: [], trader_orders: [], trades: [],
    book: {bids: [{price: "99", quantity: 3}], asks: [{price: "100", quantity: 5}]},
  }}));
  await page.route("**/api/paper/orders", async route => {
    expect(route.request().postDataJSON()).toMatchObject({symbol: "RELIANCE", side: "SELL", quantity: 5, price: "99", confirmed: true});
    await route.fulfill({json: {order_id: "test-sell", filled: 3, remaining: 2, resting: true}});
  });
  await page.route("**/api/account/portfolio", route => route.fulfill({json: {
    available_cash: "9000", holdings: [{symbol: "RELIANCE", quantity: 10, available_quantity: 10}],
  }}));
  await page.goto("/app?view=trade&symbol=RELIANCE");
  await expect(page.getByLabel("Market price", {exact: true})).toContainText("Older intraday quote");
  await expect(page.getByRole("img", {name: "RELIANCE historical price and volume chart"})).toBeVisible();
  const buy = page.getByRole("button", {name: "Buy RELIANCE", exact: true});
  const sell = page.getByRole("button", {name: "Sell RELIANCE", exact: true});
  await expect(buy).toBeEnabled();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
  for (const button of [buy, sell]) {
    await expect(button).toBeInViewport();
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await buy.tap();
  const ticket = page.locator("#paper-order-ticket");
  const shares = ticket.getByLabel("Shares", {exact: true});
  const limit = ticket.getByLabel("Limit price", {exact: true});
  await shares.fill("5");
  await limit.fill("100");
  await buy.tap();
  await expect(shares).toHaveValue("5");
  await expect(limit).toHaveValue("100");
  await sell.tap();
  await expect(ticket.getByRole("combobox", {name: "Side", exact: true})).toHaveValue("SELL");
  await expect(shares).toHaveValue("5");
  await expect(limit).toHaveValue("");
  await limit.fill("99");
  await ticket.getByRole("button", {name: "Review sell", exact: true}).tap();
  await expect(ticket.getByText("Order value at your limit")).toBeVisible();
  await ticket.getByRole("button", {name: "Confirm order", exact: true}).tap();
  await expect(ticket.getByRole("status").filter({hasText: "Partially filled"})).toContainText("3 shares filled · 2 shares open");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("mobile workspace separates virtual balances, shows order states, and saves the signed-in profile", async ({page}) => {
  await signedIn(page);
  let cash = 10_000;
  let profile = {revision: 0, name: "Paper Trader", watchlists: [{name: "Watchlist", symbols: ["RELIANCE"]}]};
  const balance = () => ({available_cash: String(cash), cash: String(cash + 2500), reserved: "2500",
    contributed: "1000000", holdings: [], activity: []});
  await page.route("**/api/account/portfolio", route => route.fulfill({json: balance()}));
  await page.route("**/api/account/funds", route => {
    expect(route.request().postDataJSON()).toEqual({amount: 1000});
    cash += 1000;
    return route.fulfill({json: {amount: "1000"}});
  });
  await page.route("**/api/account/funds/withdraw", route => {
    expect(route.request().postDataJSON()).toEqual({amount: 250.50});
    cash -= 250.50;
    return route.fulfill({json: {amount: "-250.50"}});
  });
  await page.route("**/api/account/contact", route => route.fulfill({json: {verified_email: "trader@example.com"}}));
  await page.route("**/api/account/profile", route => {
    if (route.request().method() === "PUT") {
      expect(route.request().postDataJSON()).toEqual({...profile, name: "Shiv Paper"});
      profile = {...profile, revision: profile.revision + 1, name: "Shiv Paper"};
    }
    return route.fulfill({json: profile});
  });
  await page.route(/\/api\/paper\/order-history\?/, route => {
    const completed = new URL(route.request().url()).searchParams.get("status") === "completed";
    return route.fulfill({json: {total: 1, orders: [{
      order_id: "test-order", symbol: "RELIANCE", side: "BUY", order_type: "limit", requested_price: "100",
      filled_quantity: completed ? 5 : 3, remaining_quantity: completed ? 0 : 2, average_fill_price: "100",
      status: completed ? "filled" : "partially_filled", timestamp: null,
    }]}});
  });
  await page.goto("/app?view=funds");
  await expect(page.locator(".wallet-available")).toContainText("₹10,000.00");
  await expect(page.getByText("Reserved for open buys")).toBeVisible();
  const amount = page.getByLabel("Amount in INR");
  await amount.fill("1000");
  await page.getByRole("button", {name: "Review top-up", exact: true}).tap();
  await expect(page.getByText("Available cash after transfer")).toBeVisible();
  await page.getByRole("button", {name: "Confirm top-up", exact: true}).tap();
  await expect(page.locator(".wallet-available")).toContainText("₹11,000.00");
  await page.getByRole("button", {name: "Withdraw virtual funds", exact: true}).tap();
  await amount.fill("250.50");
  await page.getByRole("button", {name: "Review withdrawal", exact: true}).tap();
  await page.getByRole("button", {name: "Confirm withdrawal", exact: true}).tap();
  await expect(page.locator(".wallet-available")).toContainText("₹10,749.50");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.getByRole("button", {name: "Open profile"}).tap();
  await expect(page.getByRole("heading", {name: "Profile", exact: true})).toBeVisible();
  await expect(page.getByText("trader@example.com", {exact: true})).toBeVisible();
  await expect(page.getByText("Verified", {exact: true})).toBeVisible();
  await page.getByLabel("Display name", {exact: true}).fill("Shiv Paper");
  await page.getByRole("button", {name: "Save name"}).tap();
  await expect(page.getByRole("heading", {name: "Shiv Paper"})).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", {name: "Shiv Paper"})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.goto("/app?view=orders");
  await expect(page.getByText("Partially filled", {exact: true})).toBeVisible();
  await expect(page.getByRole("button", {name: "Cancel order"})).toBeVisible();
  await page.getByRole("button", {name: "Completed", exact: true}).tap();
  await expect(page.getByText("Filled", {exact: true}).last()).toBeVisible();
  await expect(page.getByRole("button", {name: "Cancel order"})).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
