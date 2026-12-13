import { test, expect, type Page } from "@playwright/test";

async function addCard(page: Page, title: string) {
  await page.getByRole("button", { name: "Add card", exact: true }).first().click();
  const input = page.getByLabel(/^New card in /).first();
  await input.fill(title);
  await input.press("Enter");
  await input.press("Escape");
}

test("two people on one board see each other's cards", async ({ browser }) => {
  // separate contexts = separate storage, identity and keys, like two real people
  const otterCtx = await browser.newContext();
  const heronCtx = await browser.newContext();
  const otter = await otterCtx.newPage();
  const heron = await heronCtx.newPage();

  // Otter makes a board and starts a live session
  await otter.goto("/projects");
  await otter.getByRole("button", { name: /new project/i }).click();
  await otter.waitForURL(/\/projects\/[^/]+$/);
  await otter.getByRole("button", { name: "Share" }).click();
  await otter.getByRole("button", { name: "Start session" }).click();
  const link = await otter.getByLabel("Invite link").inputValue();
  expect(link).not.toBe("");
  await otter.keyboard.press("Escape");

  // Heron opens the invite link (add a click here if joining asks for confirmation)
  await heron.goto(link);
  await expect(heron.getByRole("main")).toBeVisible();

  // both directions: a card added on one side shows up on the other
  await addCard(otter, "Kettle from Otter");
  await expect(heron.getByText("Kettle from Otter")).toBeVisible({ timeout: 10_000 });

  await addCard(heron, "Lamp from Héron"); // non-ASCII survives encryption and sync
  await expect(otter.getByText("Lamp from Héron")).toBeVisible({ timeout: 10_000 });

  await otterCtx.close();
  await heronCtx.close();
});
