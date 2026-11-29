import { expect, test } from "@playwright/test";

test("order review previews a partial buy and a pending or immediate sell", async ({page}) => {
  test.skip(!process.env.TRADEVELOCITY_WEB_DIR, "Requires the Next.js trading terminal");
  await page.route("**/api/auth/status", route => route.fulfill({json: {
    required: true, mode: "accounts", authenticated: true,
    trader: {username: "review-test", workspace_id: "review-test", tutorial_seen: true},
  }}));
  await page.route("**/api/paper?symbol=HDFCBANK", route => route.fulfill({json: {
    orders: [], trader_orders: [], trades: [],
    book: {bids: [{price: "855", quantity: 25}], asks: [{price: "858.54", quantity: 25}]},
  }}));
  await page.route("**/api/account/portfolio", route => route.fulfill({json: {
    available_cash: "1000000", holdings: [{symbol: "HDFCBANK", quantity: 25, available_quantity: 25}],
  }}));
  await page.goto("/app?view=trade&symbol=HDFCBANK");
  const ticket = page.locator("#paper-order-ticket");
  const limit = ticket.getByLabel("Limit price", {exact: true});
  const shares = ticket.getByLabel("Shares", {exact: true});
  const preview = ticket.locator(".confirmation").getByRole("status").filter({hasText: "At current depth"});

  await shares.fill("50");
  await limit.fill("858.54");
  await ticket.getByRole("button", {name: "Review buy"}).click();
  await expect(preview).toContainText("25 could fill now · 25 would stay open");
  await ticket.getByRole("button", {name: "Back", exact: true}).click();

  await ticket.getByRole("combobox", {name: "Side", exact: true}).selectOption("SELL");
  await shares.fill("25");
  await limit.fill("860");
  await ticket.getByRole("button", {name: "Review sell"}).click();
  await expect(preview).toContainText("0 could fill now · 25 would stay open");
  await ticket.getByRole("button", {name: "Back", exact: true}).click();

  await limit.fill("855");
  await ticket.getByRole("button", {name: "Review sell"}).click();
  await expect(preview).toContainText("25 could fill now · 0 would stay open");
});
