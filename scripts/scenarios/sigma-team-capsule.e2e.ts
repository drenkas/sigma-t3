import { expect } from "e2e";

import { test, WEB } from "./t3.ts";

test(
  "A team and a saved capsule accompany a chat message once",
  WEB,
  async ({ t3, app, screen, browser }) => {
    const project = await t3.project("studio");
    const thread = await t3.thread({ project, title: "Navigation", messages: ["Start"] });
    const second = await t3.thread({ project, title: "Keyboard checks", messages: ["Verify"] });
    await t3.open(thread);
    await screen.getByLabel("Team delegation off").tap({ timeout: 120_000 });
    await screen.getByLabel("Use a team for this thread").tap();
    await screen.getByLabel("Rename preset").tap();
    await screen.getByLabel("Preset name").fill("Studio");
    await screen.getByLabel("Finish renaming").tap();
    await screen.getByLabel("Instructions for Workers").fill("Inspect the navigation first.");
    await app.screenshot("team");
    await browser.keyboard.press("Escape");
    await screen.getByLabel("Task capsules", { exact: true }).tap();
    await screen.getByRole("button", "New task").tap();
    await screen.getByLabel("Title", { exact: true }).fill("Navigation");
    await screen.getByLabel("Brief", { exact: true }).fill("Keep keyboard shortcuts accessible.");
    await screen.getByRole("dialog").getByRole("button", "Studio", { exact: true }).tap();
    await screen.getByRole("button", "Save", { exact: true }).tap();
    await screen.getByText("Sent with messages").waitFor();
    await app.screenshot("capsules");
    await browser.keyboard.press("Escape");
    await t3.open(thread);
    await screen.getByLabel("Task: Navigation", { exact: true }).waitFor();
    await screen.getByLabel("Team: Studio", { exact: true }).waitFor();
    const composer = screen.getByTestId("composer-editor");
    await composer.fill("Check the sidebar");
    await composer.press("Enter");
    const context = screen.getByText("Sigma context", { exact: true });
    await context.tap();
    await expect(
      screen.getByText(/Inspect the navigation first.*Keep keyboard shortcuts accessible/s),
    ).toHaveCount(1);
    await app.screenshot("context");
    await composer.fill("Continue");
    await composer.press("Enter");
    await screen.getByText("Continue", { exact: true }).waitFor();
    await expect(context).toHaveCount(1);
    await screen.getByText("Agent graph and log", { exact: true }).tap();
    await screen.getByText("Agent graph", { exact: true }).waitFor();
    await screen.getByText("Execution log", { exact: true }).waitFor();
    await app.screenshot("agent-graph");
    await browser.keyboard.press("Escape");
    await t3.open(second);
    await screen.getByLabel("Team delegation off").waitFor();
    await screen.getByLabel("Task capsules", { exact: true }).tap();
    await screen.getByRole("button", "Link this chat", { exact: true }).tap();
    await screen.getByText("Sent with messages").waitFor();
    await app.screenshot("linked-chats");
    await browser.keyboard.press("Escape");
    await screen.getByLabel("Team: Studio", { exact: true }).tap();
    await screen.getByLabel("Use a team for this thread").tap();
    await browser.keyboard.press("Escape");
    await composer.fill("Check tab order");
    await composer.press("Enter");
    await context.tap();
    await expect(screen.getByText(/Keep keyboard shortcuts accessible/)).toHaveCount(1);
    await expect(screen.getByText(/Inspect the navigation first/)).toHaveCount(0);
  },
);
