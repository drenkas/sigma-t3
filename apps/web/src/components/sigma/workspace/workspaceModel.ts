import type { EnvironmentId, ProjectId, ProjectTrackedFolder } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { msg } from "gt-react";

import { m } from "~/i18n/messages";

export const WORKSPACE_FILE = "CAPSULE.md";

export interface WorkspaceRef {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly workspaceRoot: string;
}

export interface WorkspaceInput {
  readonly title: string;
  readonly brief: string;
  readonly teamId: string | null;
  readonly folders: readonly {
    readonly path: string;
    readonly name: string;
    readonly role: string;
  }[];
}

const capsuleRoot = /[\\/]capsules[\\/][a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}[\\/]?$/i;

export function isWorkspaceCapsule(path: string, projectId: ProjectId) {
  return capsuleRoot.test(path) && path.replace(/[\\/]$/, "").endsWith(projectId);
}

export function workspaceRootFor(managedRoot: string, projectId: ProjectId) {
  const root = managedRoot.replace(/[\\/]+$/, "");
  const suffix = /([\\/])(?:projects|scratch)$/.exec(root);
  if (suffix && suffix.index > 0) {
    const path = [root.slice(0, suffix.index), "capsules", projectId].join(suffix[1]);
    if (isWorkspaceCapsule(path, projectId)) return path;
  }
  throw new Error(m(msg("Cannot locate the capsule folder on this server.")));
}

const readMetadata = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      teamId: Schema.NullOr(Schema.String),
      folders: Schema.Array(
        Schema.Struct({ path: Schema.String, name: Schema.String, role: Schema.String }),
      ),
    }),
  ),
);

export function serializeWorkspace({ title, brief, teamId, folders }: WorkspaceInput) {
  return [
    "---",
    "sigma-workspace: 1",
    "metadata: " + JSON.stringify({ title, teamId, folders }),
    "---",
    "",
    brief.trimEnd(),
    "",
  ].join("\n");
}

// The file describes a task. Only the server project determines which folders can be used or saved.
export function workspaceInput(
  source: string | null,
  project: { title: string; folders: readonly ProjectTrackedFolder[] },
): WorkspaceInput {
  const parsed = source
    ?.replaceAll("\r\n", "\n")
    .match(/^---\nsigma-workspace: 1\nmetadata: (.+)\n---\n\n?([\s\S]*)$/);
  const metadata = parsed ? readMetadata(parsed[1]) : null;
  if (source !== null && metadata?._tag !== "Some") {
    throw new Error(m(msg("Invalid CAPSULE.md. Restore the capsule header before continuing.")));
  }
  const data = metadata?._tag === "Some" ? metadata.value : null;
  const roles = new Map(data?.folders.map((folder) => [folder.path, folder.role]));
  return {
    title: project.title,
    brief: parsed?.[2]?.trimEnd() ?? "",
    teamId: data?.teamId ?? null,
    folders: project.folders
      .filter((folder) => !folder.discovered)
      .map(({ path, name }) => ({ path, name, role: roles.get(path) ?? "" })),
  };
}

export function workspaceBrief(input: WorkspaceInput, worktree: boolean) {
  return [
    "Task capsule: " + input.title,
    input.brief,
    worktree
      ? "Projects (use only checkouts available in this worktree):"
      : "Projects (use the available workspace folders):",
    ...input.folders.map(
      ({ name, path, role }) =>
        "- " + name + (worktree ? "" : " (" + path + ")") + (role ? " · " + role : ""),
    ),
    "Include the task and relevant project roles in each delegation.",
  ]
    .filter(Boolean)
    .join("\n");
}
