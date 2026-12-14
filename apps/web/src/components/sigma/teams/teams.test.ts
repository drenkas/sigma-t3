import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { setLocalStorageItem } from "~/hooks/useLocalStorage";

import {
  createTeamProfile,
  EMPTY_TEAMS_STORE,
  readTeamBrief,
  resolveActiveProfileId,
  TeamsStoreSchema,
  teamsStorageKey,
  withActiveProfile,
  withoutProfile,
  withProfile,
  withRole,
} from "./teams";

const environmentId = EnvironmentId.make("env-teams");
const projectId = ProjectId.make("project-1");
const threadA = ThreadId.make("thread-a");
const threadB = ThreadId.make("thread-b");

const worker = {
  id: "m1",
  instanceId: "codex",
  model: "gpt-5.5",
  label: "GPT-5.5 (Codex)",
  options: [{ id: "reasoningEffort", value: "high" }],
};

const profile = withRole(
  createTeamProfile({ id: "p1", name: "Ship", firstWorker: worker }),
  "review",
  {
    enabled: true,
    members: [{ ...worker, id: "m2", instanceId: "claudeAgent", model: "opus", options: [] }],
    instructions: "  Focus on races.  ",
  },
);

describe("team selection", () => {
  it("keeps delegation local to the thread unless a project default is chosen", () => {
    const store = withActiveProfile(withProfile(EMPTY_TEAMS_STORE, profile), threadA, "p1");
    expect(resolveActiveProfileId(store, projectId, threadA)).toBe("p1");
    expect(resolveActiveProfileId(store, projectId, threadB)).toBeNull();
    expect(
      resolveActiveProfileId({ ...store, projects: { [projectId]: "p1" } }, projectId, threadB),
    ).toBe("p1");

    const offInB = withActiveProfile(store, threadB, null);
    expect(resolveActiveProfileId(offInB, projectId, threadB)).toBeNull();
    expect(resolveActiveProfileId(offInB, projectId, threadA)).toBe("p1");

    const deleted = withoutProfile(store, "p1");
    expect(resolveActiveProfileId(deleted, projectId, threadA)).toBeNull();
  });
});

describe("readTeamBrief", () => {
  it("is empty when off and names exact delegate_task targets when on", () => {
    const store = withProfile(EMPTY_TEAMS_STORE, profile);
    setLocalStorageItem(teamsStorageKey(environmentId), store, TeamsStoreSchema);
    expect(readTeamBrief(environmentId, projectId, threadA)).toBe("");

    setLocalStorageItem(
      teamsStorageKey(environmentId),
      withActiveProfile(store, threadA, "p1"),
      TeamsStoreSchema,
    );
    const brief = readTeamBrief(environmentId, projectId, threadA);
    expect(brief).toContain(`Team "Ship"`);
    expect(brief).toContain(
      `target {"providerInstanceId":"codex","model":"gpt-5.5","options":{"reasoningEffort":"high"}}`,
    );
    expect(brief).toContain(`Review (delegate_task role "review")`);
    expect(brief).toContain(`target {"providerInstanceId":"claudeAgent","model":"opus"}`);
    expect(brief).toContain("Instructions: Focus on races.");
    expect(brief).not.toContain("QA (");
  });

  it("honors a capsule default until this thread opts out", () => {
    setLocalStorageItem(
      teamsStorageKey(environmentId),
      withProfile(EMPTY_TEAMS_STORE, profile),
      TeamsStoreSchema,
    );
    expect(readTeamBrief(environmentId, projectId, threadB, "p1")).toContain(`Team "Ship"`);
    expect(readTeamBrief(environmentId, projectId, threadB, "missing")).toBe("");
    setLocalStorageItem(
      teamsStorageKey(environmentId),
      withActiveProfile(withProfile(EMPTY_TEAMS_STORE, profile), threadB, null),
      TeamsStoreSchema,
    );
    expect(readTeamBrief(environmentId, projectId, threadB, "p1")).toBe("");
  });
});
