import { test, expect, type Page } from "@playwright/test";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function navigateToTripPlanner(page: Page) {
  const thread = crypto.randomUUID();
  await page.goto(`/?mode=trip-planner&thread=${thread}`);
  await expect(page.locator("button", { hasText: "Trip Planner" })).toHaveClass(
    /bg-emerald-500/,
  );
}

async function sendChatMessage(page: Page, message: string) {
  const textarea = page.locator("textarea").first();
  await textarea.fill(message);
  await textarea.press("Enter");
}

async function waitForAgentIdle(page: Page, timeoutMs = 90_000) {
  const loadingBar = page.locator(".bg-blue-50, .bg-blue-900\\/30", {
    hasText: "AI is planning your trip...",
  });
  await expect(loadingBar).toBeHidden({ timeout: timeoutMs });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test.describe("Trip Planner", () => {
  test("1 — loads in trip-planner mode with empty state", async ({ page }) => {
    await navigateToTripPlanner(page);

    await expect(page.getByTestId("trip-destination")).toContainText("Not set");
    await expect(page.getByTestId("trip-dates")).toContainText("Not set");
    await expect(page.getByTestId("trip-budget")).toContainText("Not set");
    await expect(page.getByTestId("trip-itinerary")).toContainText(
      "Ask the AI to plan your trip",
    );
  });

  test("2 — sets destination via agent tool call", async ({ page }) => {
    await navigateToTripPlanner(page);
    await sendChatMessage(page, "I want to go to Paris, France");
    await waitForAgentIdle(page);

    const dest = page.getByTestId("trip-destination");
    await expect(dest).not.toContainText("Not set", { timeout: 60_000 });
    const text = await dest.textContent();
    expect(text?.toLowerCase()).toContain("paris");
  });

  test("3 — sets dates via agent tool call", async ({ page }) => {
    await navigateToTripPlanner(page);
    await sendChatMessage(
      page,
      "Plan a trip to Tokyo from June 1 to June 3, 2026",
    );
    await waitForAgentIdle(page);

    const dates = page.getByTestId("trip-dates");
    await expect(dates).not.toContainText("Not set", { timeout: 30_000 });
    await expect(dates).toContainText("day");
  });

  test("4 — sets budget via agent tool call", async ({ page }) => {
    await navigateToTripPlanner(page);
    await sendChatMessage(
      page,
      "Set my trip budget to $1500 USD using set_budget. Nothing else.",
    );
    await waitForAgentIdle(page);

    const budget = page.getByTestId("trip-budget");
    await expect(budget).not.toContainText("Not set", { timeout: 60_000 });
    await expect(budget).toContainText("1,500");
  });

  test("5 — adds activities to itinerary", async ({ page }) => {
    await navigateToTripPlanner(page);
    await sendChatMessage(
      page,
      'Plan a 2-day trip to London on a $1000 budget. Add at least 2 activities.',
    );
    await waitForAgentIdle(page);

    const itinerary = page.getByTestId("trip-itinerary");
    await expect(itinerary).not.toContainText(
      "Ask the AI to plan your trip",
      { timeout: 60_000 },
    );

    const activityCards = itinerary.locator("[data-testid^='activity-']");
    await expect(activityCards.first()).toBeVisible({ timeout: 30_000 });
    const count = await activityCards.count();
    expect(count).toBeGreaterThanOrEqual(2);
  });

  test("6 — full trip planning flow (destination + dates + budget + activities)", async ({
    page,
  }) => {
    await navigateToTripPlanner(page);
    await sendChatMessage(
      page,
      "Plan a 3-day trip to Tokyo on a $2000 budget with at least 3 activities",
    );
    await waitForAgentIdle(page);

    await expect(page.getByTestId("trip-destination")).not.toContainText(
      "Not set",
      { timeout: 30_000 },
    );
    await expect(page.getByTestId("trip-dates")).not.toContainText("Not set", {
      timeout: 30_000,
    });
    await expect(page.getByTestId("trip-budget")).not.toContainText("Not set", {
      timeout: 30_000,
    });

    const activityCards = page
      .getByTestId("trip-itinerary")
      .locator("[data-testid^='activity-']");
    await expect(activityCards.first()).toBeVisible({ timeout: 30_000 });
    const count = await activityCards.count();
    expect(count).toBeGreaterThanOrEqual(3);
  });

  test("7 — multi-turn: second message updates trip state", async ({
    page,
  }) => {
    await navigateToTripPlanner(page);
    await sendChatMessage(
      page,
      "Set destination to Barcelona using add_destination.",
    );
    await waitForAgentIdle(page);

    const dest = page.getByTestId("trip-destination");
    await expect(dest).not.toContainText("Not set", { timeout: 60_000 });
    const firstDest = await dest.textContent();
    expect(firstDest?.toLowerCase()).toContain("barcelona");

    // Second turn: set budget
    await sendChatMessage(
      page,
      "Now set the budget to $2000 USD using set_budget.",
    );
    // Wait for the second turn to start processing
    const loadingBar = page.locator(".bg-blue-50, .bg-blue-900\\/30", {
      hasText: "AI is planning your trip...",
    });
    await expect(loadingBar).toBeVisible({ timeout: 10_000 }).catch(() => {});
    await waitForAgentIdle(page);

    const budget = page.getByTestId("trip-budget");
    await expect(budget).not.toContainText("Not set", { timeout: 60_000 });
    await expect(budget).toContainText("2,000");

    // Destination should still be Barcelona
    await expect(dest).not.toContainText("Not set");
  });

  test("8 — state persists after page reload (checkpoint durability)", async ({
    page,
  }) => {
    await navigateToTripPlanner(page);
    await sendChatMessage(
      page,
      "Plan a 2-day trip to Berlin on a $1000 budget. Add 2 activities.",
    );
    await waitForAgentIdle(page);

    await expect(page.getByTestId("trip-destination")).not.toContainText(
      "Not set",
      { timeout: 30_000 },
    );

    const destBefore = await page.getByTestId("trip-destination").textContent();

    await page.reload();
    await expect(
      page.locator("button", { hasText: "Trip Planner" }),
    ).toHaveClass(/bg-emerald-500/);

    // After reconnect, state should be restored from checkpoint
    const destAfter = page.getByTestId("trip-destination");
    await expect(destAfter).not.toContainText("Not set", { timeout: 30_000 });
    const restoredText = await destAfter.textContent();
    expect(restoredText).toBe(destBefore);
  });

  test("9 — show_summary displays trip summary card", async ({ page }) => {
    await navigateToTripPlanner(page);
    await sendChatMessage(
      page,
      "Plan a 2-day trip to Sydney on a $1000 budget. Add 2 activities, then show a summary.",
    );
    await waitForAgentIdle(page);

    const summary = page.getByTestId("trip-summary");
    await expect(summary).toBeVisible({ timeout: 60_000 });
    await expect(summary).toContainText("Trip Summary");
  });
});
