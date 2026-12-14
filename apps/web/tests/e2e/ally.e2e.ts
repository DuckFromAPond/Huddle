import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const AVATAR_EXEMPT_RULE = "label-content-name-mismatch";

async function settled(page: Page) {
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))),
  );
}

async function expectNoViolations(page: Page) {
  await settled(page);
  const everything = await new AxeBuilder({ page })
    .withTags(WCAG)
    .disableRules([AVATAR_EXEMPT_RULE])
    .analyze();
  const labelInName = await new AxeBuilder({ page })
    .withRules([AVATAR_EXEMPT_RULE])
    .exclude("[data-avatar]")
    .analyze();

  const violations = [...everything.violations, ...labelInName.violations];
  expect(
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
  ).toEqual([]);
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`${colorScheme} theme`, () => {
    test.use({ colorScheme });

    test("projects page", async ({ page }) => {
      await page.goto("/projects");
      await expect(page.getByRole("button", { name: /new project/i })).toBeVisible();
      await expectNoViolations(page);
    });

    test("board and share dialog", async ({ page }) => {
      await page.goto("/projects");
      await page.getByRole("button", { name: /new project/i }).click();
      await page.waitForURL(/\/projects\/[^/]+$/);
      await expect(page.getByRole("main")).toBeVisible();
      await expectNoViolations(page);

      await page.getByRole("button", { name: "Share" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expectNoViolations(page);
    });
  });
}
