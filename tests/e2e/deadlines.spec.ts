import { expect, test } from "@playwright/test";

test.skip(!process.env.E2E_BASE_URL, "Set E2E_BASE_URL to run against a deployment with the seeded demo user");

test("demo login: 'Vandaag doen' shows a condition due soon and the deal lists it under Voorwaarden", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/login");
  await page.getByRole("button", { name: "Probeer de demo" }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  const todo = page.locator("#vandaag-doen");
  await expect(todo).toBeVisible();
  const rows = todo.getByTestId("todo-row");
  expect(await rows.count()).toBeGreaterThan(0);
  expect(await rows.count()).toBeLessThanOrEqual(5); // at most 5 before "Alles tonen"

  // The most urgent alert is a deadline (seed puts conditions due within 7 days)
  const first = rows.first();
  await expect(first).toContainText(/Voorbehoud|bedenktijd|Waarborgsom|notaris|Overdracht/i);
  await first.click();

  await expect(page).toHaveURL(/\/dashboard\/[0-9a-f-]+\?section=/);
  await page.getByRole("button", { name: /Voorwaarden/ }).first().click().catch(() => {});
  await expect(page.getByTestId("condition-row").first()).toBeVisible();
  await expect(page.getByTestId("deadline-row").first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("Pipeline and Overview show the same 'Vandaag doen' list", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Probeer de demo" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  const pipeline = await page.locator("#vandaag-doen").innerText();
  await page.goto("/dashboard/overzicht");
  const overview = await page.locator("#vandaag-doen").innerText();
  expect(overview).toBe(pipeline);
});
