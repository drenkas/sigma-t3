import { isReasoningControl } from "@t3tools/client-runtime/model-traits";
import type {
  EnvironmentId,
  OrchestratorMcpDelegateTaskInput,
  ProjectId,
  ProviderOptionDescriptor,
  ServerProvider,
  ServerProviderModel,
  ThreadId,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";

import { readLocalStorageValue } from "~/hooks/useLocalStorage";

export const TEAM_ROLE_IDS = ["workers", "review", "ui", "qa"] as const;
export type TeamRoleId = (typeof TEAM_ROLE_IDS)[number];

const TeamOptionSchema = Schema.Struct({
  id: Schema.String,
  value: Schema.Union([Schema.String, Schema.Boolean]),
});

const TeamMemberSchema = Schema.Struct({
  /** One role can hold the same model twice, for parallel workers. */
  id: Schema.String,
  instanceId: Schema.String,
  model: Schema.String,
  /** Display name when picked, so the brief and editor still read well while a provider is offline. */
  label: Schema.String,
  options: Schema.Array(TeamOptionSchema),
});
export type TeamMember = typeof TeamMemberSchema.Type;

const TeamRoleSchema = Schema.Struct({
  enabled: Schema.Boolean,
  members: Schema.Array(TeamMemberSchema),
  instructions: Schema.String,
});
export type TeamRole = typeof TeamRoleSchema.Type;

const TeamProfileSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  roles: Schema.Struct({
    workers: TeamRoleSchema,
    review: TeamRoleSchema,
    ui: TeamRoleSchema,
    qa: TeamRoleSchema,
  }),
});
export type TeamProfile = typeof TeamProfileSchema.Type;

/** A thread's explicit choice, including off, takes precedence over shared defaults. */
export const TeamsStoreSchema = Schema.Struct({
  profiles: Schema.Array(TeamProfileSchema),
  threads: Schema.Record(Schema.String, Schema.NullOr(Schema.String)),
  projects: Schema.Record(Schema.String, Schema.NullOr(Schema.String)),
});
export type TeamsStore = typeof TeamsStoreSchema.Type;

export const EMPTY_TEAMS_STORE: TeamsStore = { profiles: [], threads: {}, projects: {} };

const MAX_REMEMBERED_THREADS = 300;

export function teamsStorageKey(environmentId: EnvironmentId): string {
  return `sigma:teams:v1:${environmentId}`;
}

export function readTeamsStore(environmentId: EnvironmentId): TeamsStore {
  return readLocalStorageValue(teamsStorageKey(environmentId), EMPTY_TEAMS_STORE, TeamsStoreSchema);
}

export const EMPTY_ROLE: TeamRole = { enabled: false, members: [], instructions: "" };

export function createTeamProfile(input: {
  id: string;
  name: string;
  firstWorker?: TeamMember | null;
}): TeamProfile {
  return {
    id: input.id,
    name: input.name,
    roles: {
      workers: input.firstWorker
        ? { enabled: true, members: [input.firstWorker], instructions: "" }
        : EMPTY_ROLE,
      review: EMPTY_ROLE,
      ui: EMPTY_ROLE,
      qa: EMPTY_ROLE,
    },
  };
}

export function resolveActiveProfileId(
  store: TeamsStore,
  projectId: ProjectId | null,
  threadId: ThreadId,
  capsuleProfileId?: string | null,
): string | null {
  const id = Object.hasOwn(store.threads, threadId)
    ? (store.threads[threadId] ?? null)
    : (capsuleProfileId ??
      (projectId && Object.hasOwn(store.projects, projectId)
        ? (store.projects[projectId] ?? null)
        : null));
  return id && store.profiles.some((profile) => profile.id === id) ? id : null;
}

export function withActiveProfile(
  store: TeamsStore,
  threadId: ThreadId,
  profileId: string | null,
): TeamsStore {
  const { [threadId]: _previous, ...rest } = store.threads;
  const entries = Object.entries(rest);
  const kept = entries.slice(Math.max(0, entries.length - (MAX_REMEMBERED_THREADS - 1)));
  return {
    ...store,
    threads: { ...Object.fromEntries(kept), [threadId]: profileId },
  };
}

export function withProfile(store: TeamsStore, profile: TeamProfile): TeamsStore {
  const exists = store.profiles.some((candidate) => candidate.id === profile.id);
  return {
    ...store,
    profiles: exists
      ? store.profiles.map((candidate) => (candidate.id === profile.id ? profile : candidate))
      : [...store.profiles, profile],
  };
}

/** Removes the preset and turns the team off wherever it was active. */
export function withoutProfile(store: TeamsStore, profileId: string): TeamsStore {
  const clear = (record: TeamsStore["threads"]) =>
    Object.fromEntries(
      Object.entries(record).map(([key, value]) => [key, value === profileId ? null : value]),
    );
  return {
    profiles: store.profiles.filter((profile) => profile.id !== profileId),
    threads: clear(store.threads),
    projects: clear(store.projects),
  };
}

export function withRole(profile: TeamProfile, roleId: TeamRoleId, role: TeamRole): TeamProfile {
  return { ...profile, roles: { ...profile.roles, [roleId]: role } };
}

export function profileIsActive(profile: TeamProfile): boolean {
  return TEAM_ROLE_IDS.some(
    (roleId) => profile.roles[roleId].enabled && profile.roles[roleId].members.length > 0,
  );
}

/** Providers the user can delegate to now. */
export function delegatableProviders(
  providers: ReadonlyArray<ServerProvider>,
): ReadonlyArray<ServerProvider> {
  return providers.filter(
    (provider) =>
      provider.enabled &&
      provider.installed &&
      provider.availability !== "unavailable" &&
      provider.models.length > 0,
  );
}

export function findProviderModel(
  providers: ReadonlyArray<ServerProvider>,
  instanceId: string,
  model: string,
): { provider: ServerProvider; model: ServerProviderModel | null } | null {
  const provider = providers.find((candidate) => candidate.instanceId === instanceId);
  if (!provider) return null;
  return {
    provider,
    model:
      provider.models.find(
        (candidate) => candidate.slug === model || candidate.aliases?.includes(model),
      ) ?? null,
  };
}

/** The one control the editor offers per model: its reasoning effort, when the provider has one. */
export function reasoningDescriptor(
  model: ServerProviderModel | null | undefined,
): ProviderOptionDescriptor | null {
  return model?.capabilities?.optionDescriptors?.find(isReasoningControl) ?? null;
}

// Agent prompt text stays English (docs/internals/14_i18n.md).
/* oxlint-disable t3code/no-untranslated-copy */
const ROLE_BRIEF: Record<
  TeamRoleId,
  { title: string; taskRole: NonNullable<OrchestratorMcpDelegateTaskInput["role"]>; duty: string }
> = {
  workers: {
    title: "Workers",
    taskRole: "implementation",
    duty: "Implement the work. Split it into independent parts, one child per part. Use isolation 'worktree' when more than one child edits files.",
  },
  review: {
    title: "Review",
    taskRole: "review",
    duty: "Review the integrated result for correctness bugs before you report back. Give the reviewer the diff or the files, not your conclusions.",
  },
  ui: {
    title: "UI",
    taskRole: "design",
    duty: "Own user-facing UI: layout, states, accessibility, and visual polish.",
  },
  qa: {
    title: "QA",
    taskRole: "test",
    duty: "Verify behavior end to end, run the relevant tests, and report what passed and what failed with evidence.",
  },
};
/* oxlint-enable t3code/no-untranslated-copy */

function memberTarget(member: TeamMember): string {
  const options = Object.fromEntries(member.options.map((option) => [option.id, option.value]));
  return JSON.stringify({
    providerInstanceId: member.instanceId,
    model: member.model,
    ...(member.options.length > 0 ? { options } : {}),
  });
}

/** The user-visible instruction for one preset; empty when no enabled role has a model. */
export function buildTeamBrief(profile: TeamProfile): string {
  if (!profileIsActive(profile)) return "";
  const sections = TEAM_ROLE_IDS.flatMap((roleId) => {
    const role = profile.roles[roleId];
    if (!role.enabled || role.members.length === 0) return [];
    const brief = ROLE_BRIEF[roleId];
    const lines = [
      `${brief.title} (delegate_task role "${brief.taskRole}"): ${brief.duty}`,
      ...role.members.map((member) => `- ${member.label}: target ${memberTarget(member)}`),
    ];
    const instructions = role.instructions.trim();
    if (instructions) lines.push(`Instructions: ${instructions}`);
    return [lines.join("\n")];
  });
  return [
    `Team "${profile.name.trim() || "Team"}": you are the lead. Plan the work, delegate it with delegate_task to the roles below using each target exactly as written, then integrate the results and report. Each child sees only its task, so make every task self-contained. Roles not listed are off.`,
    ...sections,
  ].join("\n\n");
}

/**
 * The team instruction to send with the next message of a thread, or "" when the team is off.
 * A capsule can suggest a default until the user chooses or disables a team here.
 */
export function readTeamBrief(
  environmentId: EnvironmentId,
  projectId: ProjectId | null,
  threadId: ThreadId,
  profileId?: string | null,
): string {
  const store = readTeamsStore(environmentId);
  const id = resolveActiveProfileId(store, projectId, threadId, profileId);
  const profile = id ? store.profiles.find((candidate) => candidate.id === id) : undefined;
  return profile ? buildTeamBrief(profile) : "";
}

export function listTeamProfiles(
  environmentId: EnvironmentId,
): ReadonlyArray<{ id: string; name: string }> {
  return readTeamsStore(environmentId).profiles.map(({ id, name }) => ({ id, name }));
}
