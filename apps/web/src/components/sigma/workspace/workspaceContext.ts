import type { EnvironmentId, ProjectId, OrchestrationProjectShell } from "@t3tools/contracts";
import { msg } from "gt-react";
import { create } from "zustand";

import { m } from "~/i18n/messages";
import { readWorkspaceSource } from "./workspaceActions";
import { workspaceInput, type WorkspaceRef } from "./workspaceModel";

const useWorkspaceTeams = create<Readonly<Record<string, string | null>>>(() => ({}));

export function useWorkspaceTeam(environmentId: EnvironmentId, projectId: ProjectId | null) {
  return useWorkspaceTeams((state) =>
    projectId ? state[JSON.stringify([environmentId, projectId])] : undefined,
  );
}

export function rememberTeam(ref: WorkspaceRef, teamId: string | null) {
  useWorkspaceTeams.setState({ [JSON.stringify([ref.environmentId, ref.projectId])]: teamId });
}

export async function readWorkspaceContext(
  environmentId: EnvironmentId,
  project: OrchestrationProjectShell,
) {
  const ref = { environmentId, projectId: project.id, workspaceRoot: project.workspaceRoot };
  const source = await readWorkspaceSource(ref);
  if (source === null)
    throw new Error(m(msg("CAPSULE.md is missing. Open Edit capsule to restore it.")));
  const input = workspaceInput(source, {
    title: project.title,
    folders: project.trackedFolders ?? [],
  });
  rememberTeam(ref, input.teamId);
  return input;
}
