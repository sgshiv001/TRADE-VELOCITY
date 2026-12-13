import { expect, test } from "@playwright/test";

test("auth pages distinguish sign in from account creation and guide email verification", async ({page}) => {
  test.skip(!process.env.TRADEVELOCITY_WEB_DIR, "Requires the Next.js trading workspace");
  await page.setViewportSize({width: 390, height: 844});
  await page.route("**/api/auth/status", route => route.fulfill({json: {
    required: true, mode: "accounts", authenticated: false, signup_verification_required: true, trader: null,
  }}));
  const token = "a".repeat(43);
  await page.route("**/api/auth/signup/start", route => {
    expect(route.request().postDataJSON()).toEqual({username: "paper_trader", email: "test@example.com"});
    return route.fulfill({status: 201, json: {verification_token: token, expires_in: 600}});
  });
  await page.route("**/api/auth/register", route => {
    expect(route.request().postDataJSON()).toMatchObject({
      agreement_version: "2026-12-13", verification_token: token, email_code: "126457",
    });
    return route.fulfill({status: 400, json: {detail: "Check your email code and try again"}});
  });

  await page.goto("/login");
  await expect(page.locator(".tv2-access-signin")).toBeVisible();
  await expect(page.getByLabel("Username or verified email")).toBeVisible();
  await expect(page.getByRole("link", {name: "Privacy", exact: true})).toHaveAttribute("href", "/policies#privacy");
  await page.getByRole("link", {name: "Create an account"}).click();
  await expect(page.locator(".tv2-access-signup")).toBeVisible();
  await expect(page.getByRole("heading", {name: "Create your account"})).toBeVisible();
  await page.getByLabel("Username").fill("paper_trader");
  await page.getByLabel("Password").fill("test-password-with-length");
  await page.getByLabel("Email", {exact: true}).fill("test@example.com");
  await page.getByRole("checkbox", {name: /accept the end-user agreement/}).check();
  await page.getByRole("button", {name: "Send email code", exact: true}).click();
  await expect(page.getByRole("heading", {name: "Verify your email"})).toBeVisible();
  await expect(page.getByRole("status")).toContainText("test@example.com");
  await page.getByLabel("Email code").fill("126457");
  await page.getByRole("button", {name: "Verify and create account"}).click();
  await expect(page.getByRole("alert").filter({hasText: "Check your email code"})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goto("/policies#privacy");
  await expect(page.getByRole("heading", {name: "Privacy policy", exact: true})).toBeVisible();
  await expect(page.getByRole("heading", {name: "End-user agreement", exact: true})).toBeVisible();
  await expect(page.getByRole("heading", {name: "Safety and acceptable use", exact: true})).toBeVisible();
});
