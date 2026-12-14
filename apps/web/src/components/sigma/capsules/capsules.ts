import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  executeAtomQuery,
  runAtomCommand,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ProjectId, ThreadGroup, ThreadId } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { msg } from "gt-react";
import { create } from "zustand";

import { m } from "~/i18n/messages";
import { readLocalStorageValue, setLocalStorageItem } from "~/hooks/useLocalStorage";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { projectEnvironment } from "~/state/projects";
import {
  CAPSULE_DIRECTORY,
  type Capsule,
  type CapsuleFields,
  capsulePathFor,
  formatCapsuleBrief,
  isCapsulePath,
  parseCapsule,
  selectActiveCapsule,
  serializeCapsule,
} from "./capsuleFormat";

const MAX_CAPSULE_FILES = 100;

export interface ProjectCapsules {
  readonly status: "loading" | "ready" | "error";
  readonly capsules: readonly Capsule[];
  readonly error: string | null;
}

// A snapshot of what this client last read from or wrote to `.sigma/capsules`. It is not live:
// edits made elsewhere show up on the next load, and a save re-reads the file before writing.
const useCapsuleStore = create<{ readonly projects: Readonly<Record<string, ProjectCapsules>> }>(
  () => ({ projects: {} }),
);

function projectKey(environmentId: EnvironmentId, projectId: ProjectId): string {
  return `${environmentId}\u0000${projectId}`;
}

function setProject(key: string, next: (previous: ProjectCapsules | undefined) => ProjectCapsules) {
  useCapsuleStore.setState(({ projects }) => ({
    projects: { ...projects, [key]: next(projects[key]) },
  }));
}

export function useProjectCapsules(
  environmentId: EnvironmentId,
  projectId: ProjectId | null,
): ProjectCapsules | null {
  return useCapsuleStore((state) =>
    projectId === null ? null : (state.projects[projectKey(environmentId, projectId)] ?? null),
  );
}

function preferenceKey(key: string) {
  return "sigma:capsules:v1:" + key;
}

export function shouldLoadCapsules(environmentId: EnvironmentId, projectId: ProjectId): boolean {
  const key = projectKey(environmentId, projectId);
  return (
    !(key in useCapsuleStore.getState().projects) &&
    readLocalStorageValue(preferenceKey(key), false, Schema.Boolean)
  );
}

/**
 * The brief to send with a thread's next message, from the locally cached snapshot of the
 * project's capsules. Null until the control has loaded them once on this client.
 */
export function readCapsuleContext(
  environmentId: EnvironmentId,
  projectId: ProjectId | null,
  threadId: ThreadId,
  group: ThreadGroup | null,
): { brief: string; teamId?: string } | null {
  if (projectId === null) return null;
  const project = useCapsuleStore.getState().projects[projectKey(environmentId, projectId)];
  if (!project) return null;
  const capsule = selectActiveCapsule(project.capsules, threadId, group?.id ?? null);
  if (!capsule) return null;
  return {
    brief: formatCapsuleBrief(capsule),
    ...(capsule.teamId ? { teamId: capsule.teamId } : {}),
  };
}

function failureText(result: AtomCommandResult<unknown, unknown>): string {
  return (
    (result._tag === "Failure" ? thrownErrorMessage(squashAtomCommandFailure(result), m) : null) ??
    m(msg("Please try again."))
  );
}

type RawFile =
  | { readonly exists: false }
  | { readonly exists: true; readonly contents: string; readonly writable: boolean };

async function readRawFile(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
): Promise<RawFile> {
  const result = await executeAtomQuery(
    appAtomRegistry,
    projectEnvironment.readFile({
      environmentId,
      input: { cwd, relativePath, allowMissing: true },
    }),
    { label: "Read task capsule", refresh: true, reportFailure: false, reportDefect: false },
  );
  if (result._tag === "Failure") throw new Error(failureText(result));
  if (result.value.exists === false) return { exists: false };
  return {
    exists: true,
    contents: result.value.contents,
    // A truncated read cannot be compared or rewritten; a link out of the root is not ours.
    writable: !result.value.truncated && result.value.readOnly !== true,
  };
}

async function listCapsulePaths(environmentId: EnvironmentId, cwd: string): Promise<string[]> {
  const result = await executeAtomQuery(
    appAtomRegistry,
    projectEnvironment.listEntries({
      environmentId,
      input: { cwd, directoryPath: CAPSULE_DIRECTORY },
    }),
    { label: "List task capsules", refresh: true, reportFailure: false, reportDefect: false },
  );
  if (result._tag === "Success") {
    return result.value.entries
      .filter((entry) => entry.kind === "file" && isCapsulePath(entry.path))
      .map((entry) => entry.path)
      .toSorted()
      .slice(0, MAX_CAPSULE_FILES);
  }
  // Listing a folder that does not exist fails; reading it as an optional file tells them apart.
  const probe = await executeAtomQuery(
    appAtomRegistry,
    projectEnvironment.readFile({
      environmentId,
      input: { cwd, relativePath: CAPSULE_DIRECTORY, allowMissing: true },
    }),
    {
      label: "Check task capsules folder",
      refresh: true,
      reportFailure: false,
      reportDefect: false,
    },
  );
  if (probe._tag === "Success" && probe.value.exists === false) return [];
  throw new Error(failureText(result));
}

const loads = new Map<string, Promise<void>>();

export function pendingCapsuleLoad(environmentId: EnvironmentId, projectId: ProjectId) {
  return loads.get(projectKey(environmentId, projectId));
}

export function loadProjectCapsules(
  environmentId: EnvironmentId,
  projectId: ProjectId,
  cwd: string,
): Promise<void> {
  const key = projectKey(environmentId, projectId);
  const pending = loads.get(key);
  if (pending) return pending;
  const loading = readProjectCapsules(environmentId, key, cwd).finally(() => loads.delete(key));
  loads.set(key, loading);
  return loading;
}

async function readProjectCapsules(environmentId: EnvironmentId, key: string, cwd: string) {
  setProject(key, (previous) => ({
    status: "loading",
    capsules: previous?.capsules ?? [],
    error: null,
  }));
  try {
    const paths = await listCapsulePaths(environmentId, cwd);
    const capsules: Capsule[] = [];
    // Keep a remote project's file requests from crowding the WebSocket while chat streams.
    for (let i = 0; i < paths.length; i += 6) {
      const batch = await Promise.all(
        paths.slice(i, i + 6).map(async (path) => {
          const file = await readRawFile(environmentId, cwd, path);
          return file.exists && file.writable ? parseCapsule(path, file.contents) : null;
        }),
      );
      capsules.push(...batch.filter((capsule) => capsule !== null));
    }
    setLocalStorageItem(
      preferenceKey(key),
      capsules.some((capsule) => capsule.status === "open"),
      Schema.Boolean,
    );
    setProject(key, () => ({
      status: "ready",
      capsules,
      error: null,
    }));
  } catch (error) {
    setProject(key, (previous) => ({
      status: "error",
      capsules: previous?.capsules ?? [],
      error: error instanceof Error ? error.message : m(msg("Could not load task capsules.")),
    }));
  }
}

/**
 * Writes a capsule after reading its file again. An edit must find the exact text it loaded, and
 * a new capsule must find no file at its path. The file RPC has no atomic compare-and-swap.
 */
export async function saveCapsule(input: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly cwd: string;
  readonly previous: Capsule | null;
  readonly fields: Omit<CapsuleFields, "updatedAt">;
}): Promise<Capsule> {
  const { environmentId, projectId, cwd, previous } = input;
  await pendingCapsuleLoad(environmentId, projectId);
  const relativePath =
    previous?.path ?? capsulePathFor(input.fields.title, input.fields.id.replaceAll("-", ""));
  if (!isCapsulePath(relativePath)) throw new Error(m(msg("This task file name is not allowed.")));

  const current = await readRawFile(environmentId, cwd, relativePath);
  if (previous) {
    if (!current.exists || current.contents !== previous.source)
      throw new Error(
        m(msg("This task changed on disk since it was loaded. Reload it and try again.")),
      );
  } else if (current.exists) {
    throw new Error(m(msg("A file already exists at this task's path. Try again.")));
  }
  if (current.exists && !current.writable)
    throw new Error(m(msg("This task file cannot be written from here.")));

  const fields: CapsuleFields = { ...input.fields, updatedAt: new Date().toISOString() };
  const capsule: Capsule = {
    ...fields,
    path: relativePath,
    source: serializeCapsule(fields),
  };
  const written = await runAtomCommand(
    appAtomRegistry,
    projectEnvironment.writeFile,
    { environmentId, input: { cwd, relativePath, contents: capsule.source } },
    { label: "Save task capsule", reportFailure: false },
  );
  if (written._tag === "Failure") throw new Error(failureText(written));

  setLocalStorageItem(preferenceKey(projectKey(environmentId, projectId)), true, Schema.Boolean);
  setProject(projectKey(environmentId, projectId), (project) => ({
    status: project?.status ?? "ready",
    error: project?.error ?? null,
    capsules: [
      ...(project?.capsules ?? []).filter((existing) => existing.path !== relativePath),
      capsule,
    ].toSorted((a, b) => a.path.localeCompare(b.path)),
  }));
  return capsule;
}
