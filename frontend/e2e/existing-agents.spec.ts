import { test, expect, type Page } from "@playwright/test";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function waitForAgentIdle(page: Page, timeoutMs = 90_000) {
  const loadingBar = page.locator(".bg-blue-50, .bg-blue-900\\/30", {
    hasText: "AI is working...",
  });
  await expect(loadingBar).toBeHidden({ timeout: timeoutMs });
}

async function sendChatMessage(page: Page, message: string) {
  const textarea = page.locator("textarea").first();
  await textarea.fill(message);
  await textarea.press("Enter");
}

// ---------------------------------------------------------------------------
// Regression tests — existing template editor modes still work
// ---------------------------------------------------------------------------

test.describe("Template Editor (regression)", () => {
  test("1 — FE Tools mode loads and is active by default", async ({
    page,
  }) => {
    const thread = crypto.randomUUID();
    await page.goto(`/?thread=${thread}`);
    const feToolsBtn = page.locator("button", { hasText: "FE Tools" });
    await expect(feToolsBtn).toHaveClass(/bg-blue-500/);
    await expect(page.locator("text=Template Editor")).toBeVisible();
  });

  test("2 — FE Tools mode creates sections via chat", async ({ page }) => {
    const thread = crypto.randomUUID();
    await page.goto(`/?mode=fe-tools&thread=${thread}`);
    await expect(
      page.locator("button", { hasText: "FE Tools" }),
    ).toHaveClass(/bg-blue-500/);

    await sendChatMessage(
      page,
      "Create a welcome email with a header that says Hello World",
    );
    await waitForAgentIdle(page);

    // Section cards appear inside the drop zone after the agent runs
    const sectionCards = page.locator(
      ".group.flex.items-center.gap-2.p-3.rounded-lg",
    );
    await expect(sectionCards.first()).toBeVisible({ timeout: 60_000 });
    const count = await sectionCards.count();
    expect(count).toBeGreaterThanOrEqual(1);
  });

  test("3 — mode switching resets to new thread", async ({ page }) => {
    const thread = crypto.randomUUID();
    await page.goto(`/?mode=fe-tools&thread=${thread}`);
    await expect(
      page.locator("button", { hasText: "FE Tools" }),
    ).toHaveClass(/bg-blue-500/);

    // Switch to Trip Planner
    await page.locator("button", { hasText: "Trip Planner" }).click();
    await expect(
      page.locator("button", { hasText: "Trip Planner" }),
    ).toHaveClass(/bg-emerald-500/);

    // Trip planner should show empty state
    await expect(page.getByTestId("trip-destination")).toContainText("Not set");

    // Switch back to FE Tools
    await page.locator("button", { hasText: "FE Tools" }).click();
    await expect(
      page.locator("button", { hasText: "FE Tools" }),
    ).toHaveClass(/bg-blue-500/);
  });
});
