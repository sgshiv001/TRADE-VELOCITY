import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

const symbol = process.env.TRADEVELOCITY_FUNDED_E2E_SYMBOL ?? "ITC";
test.skip(!process.env.TRADEVELOCITY_FUNDED_E2E, "Requires a dedicated accounts test or an authorized hosted smoke test");
test.use({ignoreHTTPSErrors: process.env.TRADEVELOCITY_E2E_ALLOW_SELF_SIGNED === "1"});

test("Explore Markets matches a partial and full fill in two live trader views", async ({browser, baseURL}) => {
  test.setTimeout(120_000);
  if (!baseURL) throw new Error("A funded workspace URL is required");
  const origin = new URL(baseURL).origin;
  const sellerContext = await browser.newContext({baseURL, ignoreHTTPSErrors: process.env.TRADEVELOCITY_E2E_ALLOW_SELF_SIGNED === "1"});
  const buyerContext = await browser.newContext({baseURL, ignoreHTTPSErrors: process.env.TRADEVELOCITY_E2E_ALLOW_SELF_SIGNED === "1"});
  const accounts: {page: Page; headers: Record<string, string>; open: Set<string>}[] = [];
  const orderPath = "/api/paper/orders";
  const bookPath = `/api/paper?symbol=${symbol}`;
  try {
    for (const [role, context] of [["seller", sellerContext], ["buyer", buyerContext]] as const) {
      const page = await context.newPage();
      const signup = await context.request.post("/api/auth/register", {headers: {Origin: origin}, data: {
        username: `qa_${role}_${randomUUID().replaceAll("-", "").slice(0, 14)}`, password: `QA-${randomUUID()}`,
      }});
      expect(signup.ok(), `Register test ${role}`).toBeTruthy();
      const auth = await (await context.request.get("/api/auth/status")).json();
      const headers = {Origin: origin, "X-Session-ID": auth.trader.workspace_id};
      accounts.push({page, headers, open: new Set()});
      await expect(await context.request.post("/api/auth/tutorial", {headers})).toBeOK();
      await page.goto("/app?view=markets");
      await page.getByLabel("Filter stocks").fill(symbol);
      await page.getByRole("button", {name: `Open ${symbol} details`, exact: true}).click();
      await expect(page).toHaveURL(/view=markets.*detail=stock/);
      await expect(page.getByRole("img", {name: `${symbol} historical price and volume chart`}).locator("canvas").first()).toBeVisible();
      await expect(page.getByRole("heading", {name: `Shared trader orders · ${symbol}`})).toBeVisible();
      await expect(page.getByRole("button", {name: `Buy ${symbol}`})).toBeEnabled();
      await expect(page.getByRole("button", {name: `Sell ${symbol}`})).toBeEnabled();
      await expect(page.getByText("Connected", {exact: true})).toBeVisible();
    }
    const [seller, buyer] = accounts;
    const request = seller.page.request;
    await expect(await request.post(`/api/paper/liquidity/${symbol}`, {headers: seller.headers})).toBeOK();
    const depth = await (await request.get(bookPath, {headers: seller.headers})).json();
    expect(depth.trader_orders, "QA uses a symbol with an empty trader book").toEqual([]);
    const seed = await request.post(orderPath, {headers: {...seller.headers, "Idempotency-Key": randomUUID()}, data: {
      order_id: randomUUID(), symbol, side: "BUY", quantity: 10, price: depth.book.asks[0].price, confirmed: true,
    }});
    await expect(seed).toBeOK();
    const seeded = await seed.json();
    if (seeded.resting) seller.open.add(seeded.order_id);
    expect(seeded.filled).toBe(10);
    expect(seeded.trades.every((trade: {sell_order_id: string}) => trade.sell_order_id.startsWith("SIM-"))).toBeTruthy();
    const price = (Number(depth.book.asks[0].price) + 5).toFixed(2);

    async function submit(page: Page, side: "buy" | "sell") {
      await page.getByRole("button", {name: `Review ${side}`}).click();
      const response = page.waitForResponse(reply => reply.url().endsWith(orderPath) && reply.request().method() === "POST");
      await page.getByRole("button", {name: "Confirm order", exact: true}).click();
      const result = await response;
      expect(result.ok(), `Confirm ${side} order`).toBeTruthy();
      return result.json();
    }

    await seller.page.getByRole("button", {name: `Sell ${symbol}`}).click();
    await expect(seller.page.getByText("10 shares available to sell.", {exact: true})).toBeVisible();
    await seller.page.getByLabel("Shares", {exact: true}).fill("10");
    await seller.page.getByLabel("Limit price", {exact: true}).fill(price);
    const offer = await submit(seller.page, "sell");
    if (offer.resting) seller.open.add(offer.order_id);
    expect(offer.remaining).toBe(10);
    const offers = buyer.page.getByRole("table", {name: "Sell orders"});
    const buy = offers.getByRole("button", {name: /^Buy from order #/});
    await expect(buy).toBeVisible();
    await expect(offers.getByText(/^Trader [A-F0-9]{8}$/)).toBeVisible();
    await buy.click();
    await expect(buyer.page.getByLabel("Shares", {exact: true})).toHaveValue("10");
    await buyer.page.getByLabel("Shares", {exact: true}).fill("4");
    const partial = await submit(buyer.page, "buy");
    if (partial.resting) buyer.open.add(partial.order_id);
    expect(partial.trades.map((trade: {sell_order_id: string}) => trade.sell_order_id)).toEqual([offer.order_id]);
    for (const {page} of accounts) {
      await expect(page.getByRole("table", {name: "Sell orders"}).getByText("6", {exact: true})).toBeVisible({timeout: 7000});
    }
    await buy.click();
    await expect(buyer.page.getByLabel("Shares", {exact: true})).toHaveValue("6");
    const completed = await submit(buyer.page, "buy");
    if (completed.resting) buyer.open.add(completed.order_id);
    expect(completed.filled).toBe(6);
    expect(completed.trades[0].sell_order_id).toBe(offer.order_id);
    seller.open.delete(offer.order_id);

    for (const {page} of accounts) {
      await expect(page.getByText("No open trader offers.")).toBeVisible({timeout: 7000});
      await expect(page.getByRole("heading", {name: "Active orders · 0"})).toBeVisible();
      await page.getByRole("button", {name: "Orders", exact: true}).click();
      await page.getByRole("button", {name: "Completed", exact: true}).click();
      await expect(page.getByRole("row").filter({hasText: symbol}).filter({hasText: "Filled"}).first()).toBeVisible();
    }
    for (const {page, headers} of accounts) {
      const wallet = await (await page.request.get("/api/account/portfolio", {headers})).json();
      expect(wallet.holdings.find((row: {symbol: string}) => row.symbol === symbol)?.quantity ?? 0).toBe(page === buyer.page ? 10 : 0);
    }
    await buyer.page.goBack();
    await expect(buyer.page.getByRole("button", {name: "← Back to Explore markets"})).toBeVisible();
    await buyer.page.getByRole("button", {name: "← Back to Explore markets"}).click();
    await expect(buyer.page.getByLabel("Filter stocks")).toBeVisible();
  } finally {
    for (const {page, headers, open} of accounts) {
      for (const id of open) await page.request.delete(`${orderPath}/${id}`, {headers}).catch(() => {});
      await page.request.post("/api/auth/logout", {headers}).catch(() => {});
    }
    await sellerContext.close();
    await buyerContext.close();
  }
});
