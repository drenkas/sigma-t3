import { expect } from "e2e";
import * as Effect from "effect/Effect";

import { T3_HOME } from "../e2e.config.ts";
import { makeState, rpcClient, runPromise, test, WEB } from "./t3.ts";

test(
  "A reordered team becomes a runnable workflow with an approval step",
  WEB,
  async ({ t3, app, screen, browser }) => {
    const project = await t3.project("workflow-studio");
    const thread = await t3.thread({ project, title: "Studio", messages: ["Hello"] });
    const previous = await runPromise(
      Effect.gen(function* () {
        const client = yield* rpcClient(T3_HOME, app.baseUrl ?? "");
        const settings = yield* client["server.getSettings"]({});
        yield* client["server.updateSettings"]({ patch: { workflowsEnabled: true } });
        return settings.workflowsEnabled;
      }).pipe(Effect.scoped),
    );
    await using _cleanup = {
      [Symbol.asyncDispose]: () =>
        runPromise(
          Effect.gen(function* () {
            const client = yield* rpcClient(T3_HOME, app.baseUrl ?? "");
            yield* client["workflows.deleteDefinition"]({ name: "studio-check.ts" });
            yield* client["server.updateSettings"]({ patch: { workflowsEnabled: previous } });
          }).pipe(Effect.scoped),
        ),
    };
    await t3.open(thread);
    await screen.getByLabel("Team delegation off").tap({ timeout: 120_000 });
    await screen.getByLabel("Use a team for this thread").tap();
    await screen.getByText("Review", { exact: true }).tap();
    await screen.getByRole("button", "Add model", { exact: true }).tap();
    await screen.getByLabel("Instructions for Review").fill("Review `code` and ${files}.");
    await browser.keyboard.press("Escape");
    await t3.open("/workflows?definitions=true");
    await screen.getByRole("button", "From team").tap();
    await screen.getByLabel("Workflow name").fill("studio-check");
    await screen.getByLabel("Move review-1 up").tap();
    await app.screenshot("workflow-builder");
    await screen.getByRole("button", "Review draft").tap();
    await screen.getByRole("button", "Save", { exact: true }).tap();
    await screen.getByText("Saved and running", { exact: true }).waitFor();
    const saved = await runPromise(
      Effect.gen(function* () {
        const client = yield* rpcClient(T3_HOME, app.baseUrl ?? "");
        const definitions = yield* client["workflows.getDefinition"]({});
        return definitions.files.find((file) => file.name === "studio-check.ts");
      }).pipe(Effect.scoped),
    );
    expect(saved?.workflows).toContain("studio-check@1");
    expect(saved?.source).toContain("Review `code` and ${files}.");
    await runPromise(
      makeState(T3_HOME).cli([
        "workflow",
        "start",
        "studio-check",
        "--input",
        JSON.stringify({ project, task: "Check the sidebar" }),
        "--key",
        "studio",
      ]),
    );
    await t3.open("/workflows");
    await screen.getByText("Continue to workers-1?", { exact: true }).waitFor();
    await app.screenshot("workflow-approval");
  },
);
