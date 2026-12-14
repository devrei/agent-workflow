import { expect, test } from "@playwright/test";

async function mockConfig(page, mode = "hosted") {
  await page.route("**/api/config", (route) => route.fulfill({ json: { mode } }));
}

test("primary recruiter routes remain navigable", async ({ page }) => {
  await mockConfig(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("AI workflows you can");

  await page.getByRole("link", { name: "Live demo", exact: true }).click();
  await expect(page).toHaveURL(/\/demo\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("workflow");

  await page.getByRole("link", { name: "Technology" }).click();
  await expect(page).toHaveURL(/\/technology\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Designed as");

  await page.getByRole("link", { name: "FAQ" }).click();
  await expect(page).toHaveURL(/\/faq\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Questions, answered");

  await page.getByRole("link", { name: /Source data/ }).click();
  await expect(page).toHaveURL(/\/documents\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Useful source data");
  await page.locator(".profile-card-link").first().click();
  await expect(page).toHaveURL(/\/documents\/[^/]+\/$/);
  await expect(page.locator("main")).toBeVisible();
});

test("sanitizes input before a streamed hosted workflow", async ({ page }) => {
  let submittedBody;
  await mockConfig(page);
  await page.route("**/api/workflow/stream", async (route) => {
    submittedBody = route.request().postDataJSON();
    await route.fulfill({
      contentType: "application/x-ndjson",
      body: [
        { type: "node", node: "documents", status: "running" },
        { type: "node", node: "documents", status: "complete", documents: ["Seattle branch — Edge systems"] },
        { type: "node", node: "answer", status: "running" },
        { type: "node", node: "answer", status: "complete" },
        { type: "result", answer: "The Seattle branch handles edge systems." },
      ].map((event) => JSON.stringify(event)).join("\n") + "\n",
    });
  });

  await page.goto("/demo/");
  await expect(page.getByText("Automatic sanitization:")).toBeVisible();
  await page.getByLabel("Ask about the documents in English").fill(
    "Email me@example.com, call 415-555-2671, visit https://example.com, and damn it.",
  );
  await page.getByRole("button", { name: "Run the workflow →" }).click();

  await expect(page.getByText("The Seattle branch handles edge systems.")).toBeVisible();
  await expect(page.getByText(/Removed before sending:/)).toContainText("email addresses");
  await expect(page.getByText(/Removed before sending:/)).toContainText("phone numbers");
  await expect(page.getByText(/Removed before sending:/)).toContainText("web links");
  await expect(page.getByText(/Removed before sending:/)).toContainText("common explicit language");
  await expect(page.getByText("24/25 browser runs remaining")).toBeVisible();
  expect(submittedBody.question).toBe(
    "Email [email], call [phone], visit [link] and [language] it.",
  );
  expect(submittedBody.audio).toBeNull();
});

test("locks an exhausted browser quota before any workflow request", async ({ page }) => {
  let workflowRequests = 0;
  const now = Date.now();
  await page.addInitScript(({ timestamps }) => {
    window.localStorage.setItem("agent-workflow-request-history-v1", JSON.stringify(timestamps));
  }, { timestamps: Array.from({ length: 25 }, (_, index) => now - index) });
  await mockConfig(page);
  await page.route("**/api/workflow/stream", (route) => {
    workflowRequests += 1;
    return route.abort();
  });

  await page.goto("/demo/");
  await expect(page.getByText("0/25 browser runs remaining")).toBeVisible();
  await expect(page.getByRole("button", { name: "Browser limit reached" })).toBeDisabled();
  expect(workflowRequests).toBe(0);
});

test("fails safely when the backend is unavailable", async ({ page }) => {
  await page.route("**/api/config", (route) => route.fulfill({ status: 503, json: { detail: "offline" } }));
  await page.goto("/demo/");
  await expect(page.getByText("Backend unavailable")).toBeVisible();
  await expect(page.getByRole("button", { name: "Backend required" })).toBeDisabled();
  await expect(page.getByText(/Connect the FastAPI service/)).toBeVisible();
});
