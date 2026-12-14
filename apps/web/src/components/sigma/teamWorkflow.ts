import type { TeamProfile, TeamRoleId } from "./teams/teams";

const duties: Record<TeamRoleId, string> = {
  workers: "Implement the requested changes, taking earlier work into account.",
  ui: "Implement the UI and check accessibility and layout.",
  review: "Review the changes for regressions and report findings without editing files.",
  qa: "Verify the changes and report results and remaining gaps.",
};

export function teamWorkflowSteps(profile: TeamProfile) {
  return (["workers", "ui", "review", "qa"] as const).flatMap((role) => {
    const config = profile.roles[role];
    if (!config.enabled) return [];
    return config.members.map(({ instanceId, model, options, label }, index) => ({
      name: `${role}-${index + 1}`,
      label,
      instruction: config.instructions.trim() || duties[role],
      model: { instanceId, model, options },
    }));
  });
}

export function teamWorkflowDraft(
  name: string,
  steps: ReturnType<typeof teamWorkflowSteps>,
  confirm: boolean,
) {
  const stages = steps.map(({ label: _label, ...step }) => step);
  // All user-entered strings stay data, including backticks and interpolation in instructions.
  // oxlint-disable-next-line t3code/no-untranslated-copy -- workflow source and agent instructions
  return `const stages = ${JSON.stringify(stages, null, 2)};

T3.workflow(
  ${JSON.stringify(name)},
  { version: 1, concurrency: 1, payload: Schema.Struct({ project: Schema.String, task: Schema.String }) },
  Effect.fn(function* ({ project, task }) {
    const reports = [];
    for (const stage of stages) {
${
  confirm
    ? `      if (reports.length > 0) {
        const answer = yield* T3.ask("approve-" + stage.name, {
          title: "Continue to " + stage.name + "?",
          choices: ["Continue", "Stop"],
        });
        if (Option.isNone(answer) || answer.value.choice !== "Continue") return yield* T3.stop("Stopped");
      }
`
    : ""
}      const result = yield* T3.agent(stage.name, {
        project,
        model: stage.model,
        brief: [task, stage.instruction, ...reports].join("\\n\\n"),
      });
      reports.push(stage.name + "\\n" + result.value);
    }
    return reports;
  }),
);
`;
}
