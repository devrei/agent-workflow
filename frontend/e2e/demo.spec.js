import { expect, test } from "@playwright/test";

async function mockConfig(page, mode = "hosted") {
  await page.route("**/api/config", (route) => route.fulfill({ json: { mode } }));
}

test("primary recruiter routes remain navigable", async ({ page }) => {
  await mockConfig(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("AI workflows you can");

  await page.getByRole("link", { name: "Try live demo", exact: true }).click();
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
        { type: "node", node: "agent", status: "running" },
        { type: "node", node: "agent", status: "complete" },
        { type: "node", node: "tools", status: "running" },
        { type: "step", round: 1, tool: "read_branch", input: "Seattle", ok: true, found: ["Seattle"] },
        { type: "node", node: "tools", status: "complete", documents: ["Seattle branch — Edge systems"] },
        { type: "node", node: "agent", status: "running" },
        { type: "node", node: "agent", status: "complete" },
        { type: "stopped", rounds: 1, reason: "answered" },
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
  const choices = page.getByLabel("What the AI chose");
  await expect(choices).toContainText("Read the Seattle profile");
  await expect(choices).toContainText("Decided it had enough");
  await expect(page.getByText(/Profiles the AI read: Seattle branch/)).toBeVisible();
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

test("pauses a proposed action until a human approves it", async ({ page }) => {
  let decisionBody;
  await mockConfig(page);
  await page.route("**/api/workflow/stream", async (route) => {
    await route.fulfill({
      contentType: "application/x-ndjson",
      body: [
        { type: "node", node: "documents", status: "running" },
        { type: "node", node: "documents", status: "complete", documents: ["Atlanta branch — Cold chain"] },
        { type: "node", node: "propose", status: "running" },
        { type: "node", node: "propose", status: "complete" },
        {
          type: "approval_required",
          workflow_id: "safe-demo-workflow-id-123",
          proposal: "Atlanta: prepare a fictional monitored-lane pilot for review.",
          audit: [
            { event: "workflow_started", at: "2026-12-15T20:00:00Z" },
            { event: "approval_requested", at: "2026-12-15T20:00:01Z" },
          ],
        },
      ].map((event) => JSON.stringify(event)).join("\n") + "\n",
    });
  });
  await page.route("**/api/approval/*/decision", async (route) => {
    decisionBody = route.request().postDataJSON();
    await route.fulfill({
      contentType: "application/x-ndjson",
      body: [
        { type: "node", node: "approval", status: "complete" },
        { type: "node", node: "execute", status: "running" },
        { type: "node", node: "execute", status: "complete" },
        {
          type: "result",
          answer: "Approved. The fictional follow-up action was simulated; no external system was changed.",
          approved: true,
          audit: [
            { event: "workflow_started", at: "2026-12-15T20:00:00Z" },
            { event: "approval_requested", at: "2026-12-15T20:00:01Z" },
            { event: "proposal_approved", at: "2026-12-15T20:00:02Z" },
            { event: "simulation_executed", at: "2026-12-15T20:00:02Z" },
            { event: "workflow_completed", at: "2026-12-15T20:00:02Z" },
          ],
        },
      ].map((event) => JSON.stringify(event)).join("\n") + "\n",
    });
  });

  await page.goto("/demo/");
  await expect(page.getByLabel("Integration checkpoints")).toContainText("LaunchDarkly");
  await expect(page.getByLabel("Integration checkpoints")).toContainText("OTel → Grafana");
  await page.getByRole("radio", { name: /Approval workflow/ }).check();
  await page.getByLabel("Describe a fictional action for review").fill("Prepare an Atlanta pilot.");
  await page.getByRole("button", { name: "Run the workflow →" }).click();

  await expect(page.getByLabel("Integrations used by documents")).toContainText("MCP");
  await expect(page.getByLabel("Integrations used by propose")).toContainText("Ollama API");
  await expect(page.getByLabel("Integrations used by approval")).toContainText("LangGraph");
  await expect(page.getByText("Atlanta: prepare a fictional monitored-lane pilot for review.")).toBeVisible();
  await expect(page.getByText("approval requested")).toBeVisible();
  await page.getByRole("button", { name: "Approve simulation" }).click();
  await expect(page.getByText(/The fictional follow-up action was simulated/)).toBeVisible();
  await expect(page.getByText("simulation executed")).toBeVisible();
  expect(decisionBody).toEqual({ approved: true });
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
