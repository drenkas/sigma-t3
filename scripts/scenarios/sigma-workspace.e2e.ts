import { expect } from "e2e";
import * as Effect from "effect/Effect";

import { T3_HOME } from "../e2e.config.ts";
import { rpcClient, runPromise, test, WEB } from "./t3.ts";

test(
  "A capsule shares a brief and selected repositories across chats without expanding source projects",
  WEB,
  async ({ t3, app, screen, browser }) => {
    const api = await t3.project("payments-api");
    const ui = await t3.project("store-ui");
    const original = await t3.thread({
      project: ui,
      title: "Ordinary thread",
      messages: ["Hello"],
    });
    const snapshot = () =>
      runPromise(
        Effect.gen(function* () {
          const client = yield* rpcClient(T3_HOME, app.baseUrl ?? "");
          const { projects } = yield* client["orchestration.getArchivedShellSnapshot"]({});
          const capsule = projects.find((project) => project.title === "Checkout rollout");
          if (!capsule) throw new Error("Missing capsule project");
          const { folders } = yield* client["workspace.listFolders"]({ projectId: capsule.id });
          return {
            capsule,
            folders,
            sources: projects.filter((p) => p.workspaceRoot === api || p.workspaceRoot === ui),
          };
        }).pipe(Effect.scoped),
      );
    await t3.open(original);
    await screen.getByRole("button", "Capsules", { exact: true }).tap({ timeout: 120_000 });
    await screen.getByRole("button", "New capsule").tap();
    await screen.getByLabel("Capsule name").fill("Checkout rollout");
    await screen.getByLabel("Task brief").fill("Keep payment retries idempotent.");
    await screen.getByRole("checkbox", /payments-api/).tap();
    await screen.getByRole("checkbox", /store-ui/).tap();
    await screen.getByLabel("Role of payments-api").fill("Handle duplicate requests");
    await screen.getByLabel("Role of store-ui").fill("Preserve checkout state");
    await app.screenshot("capsule-form");
    await screen.getByRole("button", "Create capsule").tap();
    const edit = screen.getByRole("button", "Edit capsule", { exact: true });
    await edit.waitFor();
    const { capsule, folders, sources } = await snapshot();
    t3.trackProject(capsule.id);
    expect(capsule.workspaceRoot).toBe(`${T3_HOME}/capsules/${capsule.id}`);
    expect(capsule.defaultThreadEnvMode).toBe("local");
    expect(folders.map((f) => [f.path, f.state])).toEqual([
      [api, "git"],
      [ui, "git"],
    ]);
    expect(sources.map((p) => p.trackedFolders ?? [])).toEqual([[], []]);
    await browser.locator("[data-chat-provider-model-picker-label]").first().tap();
    await screen.getByRole("option", /^Multi turn/).tap();
    const composer = screen.getByTestId("composer-editor");
    await composer.fill("Review the payment flow");
    await composer.press("Enter");
    const context = screen.getByText("Sigma context", { exact: true });
    await context.tap();
    await screen.getByText("first fixture turn complete", { exact: true }).waitFor();
    await expect(
      screen.getByText(
        /Keep payment retries idempotent.*Handle duplicate requests.*Preserve checkout state/s,
      ),
    ).toHaveCount(1);
    await app.screenshot("shared-task");
    await edit.tap();
    await screen.getByLabel("Task brief").fill("Review retries in the API only.");
    await screen.getByLabel("Remove store-ui").tap();
    await screen.getByRole("button", "Save changes", { exact: true }).tap();
    await screen.getByRole("button", /^Capsules \(1\)/).tap();
    await screen.getByRole("button", "New chat in Checkout rollout").waitFor();
    expect((await snapshot()).folders.map((f) => f.path)).toEqual([api]);
    await app.screenshot("capsule-list");
    await screen.getByRole("button", "New chat in Checkout rollout").tap();
    await edit.waitFor();
    await expect(context).toHaveCount(0);
    await composer.fill("Verify again");
    await composer.press("Enter");
    await context.tap();
    await expect(
      screen.getByText(/Review retries in the API only.*Handle duplicate requests/s),
    ).toHaveCount(1);
    await expect(screen.getByText(/Preserve checkout state/)).toHaveCount(0);
    await t3.open(original);
    await screen.getByRole("button", "Task capsules", { exact: true }).waitFor();
  },
);
