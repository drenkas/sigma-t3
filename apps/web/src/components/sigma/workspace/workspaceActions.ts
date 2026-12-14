import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  executeAtomQuery,
  runAtomCommand,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";
import {
  AuthOrchestrationOperateScope,
  AuthFilesystemWriteScope,
  EnvironmentId,
  PROJECT_TRACKED_FOLDERS_MAX,
  ProjectId,
  type ProjectTrackedFolder,
} from "@t3tools/contracts";
import {
  fileBasename,
  isAbsolutePath,
  isSameOrInsideProjectPath,
  normalizeProjectPathForComparison,
} from "@t3tools/shared/path";
import * as Schema from "effect/Schema";
import { msg } from "gt-react";

import { m } from "~/i18n/messages";
import { newProjectId } from "~/lib/utils";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { environmentProjects, projectEnvironment } from "~/state/projects";
import { readEnvironmentScope } from "~/state/session";
import {
  WORKSPACE_FILE,
  type WorkspaceInput,
  type WorkspaceRef,
  isWorkspaceCapsule,
  serializeWorkspace,
  workspaceRootFor,
} from "./workspaceModel";

const FOLDER_NAME_MAX = 128;

/**
 * A save that stopped part way. When `ref` is set the project exists: save again as an edit of
 * `{ ref, source: null }` to finish. Nothing is ever deleted to roll back.
 */
export class WorkspaceSaveError extends Schema.TaggedError<WorkspaceSaveError>()(
  "WorkspaceSaveError",
  {
    message: Schema.String,
    ref: Schema.NullOr(
      Schema.Struct({
        environmentId: EnvironmentId,
        projectId: ProjectId,
        workspaceRoot: Schema.String,
      }),
    ),
  },
) {}

export const isWorkspaceSaveError = Schema.is(WorkspaceSaveError);

function saveError(message: string, ref: WorkspaceRef | null = null) {
  return new WorkspaceSaveError({ message, ref });
}

function failureText(result: AtomCommandResult<unknown, unknown>): string {
  return (
    (result._tag === "Failure" ? thrownErrorMessage(squashAtomCommandFailure(result), m) : null) ??
    m(msg("Please try again."))
  );
}

function assertCanOperate(environmentId: EnvironmentId) {
  if (
    !readEnvironmentScope(environmentId, AuthOrchestrationOperateScope) ||
    !readEnvironmentScope(environmentId, AuthFilesystemWriteScope)
  )
    throw saveError(m(msg("This connection cannot create or change projects.")));
}

/** The folders to track, checked so none aliases another or the workspace's own folder. */
export function checkedWorkspaceFolders(
  workspaceRoot: string,
  folders: WorkspaceInput["folders"],
): ProjectTrackedFolder[] {
  if (folders.length > PROJECT_TRACKED_FOLDERS_MAX)
    throw saveError(
      m(msg`A workspace can track at most ${{ max: PROJECT_TRACKED_FOLDERS_MAX }} folders.`),
    );
  const seen = new Set<string>();
  return folders.map((folder) => {
    const path = folder.path.trim();
    if (!isAbsolutePath(path))
      throw saveError(m(msg`Choose a full folder path instead of ${{ path }}.`));
    const key = normalizeProjectPathForComparison(path);
    if (seen.has(key)) throw saveError(m(msg`The folder ${{ path }} is listed twice.`));
    seen.add(key);
    if (
      isSameOrInsideProjectPath(workspaceRoot, path) ||
      isSameOrInsideProjectPath(path, workspaceRoot)
    )
      throw saveError(
        m(msg`The folder ${{ path }} overlaps the workspace's own folder. Choose another one.`),
      );
    const name = (folder.name.trim() || fileBasename(path)).slice(0, FOLDER_NAME_MAX).trim();
    return { path, name: name || path.slice(0, FOLDER_NAME_MAX) };
  });
}

type WorkspaceFile =
  | { readonly exists: false }
  | { readonly exists: true; readonly contents: string; readonly writable: boolean };

async function readWorkspaceFile(
  environmentId: EnvironmentId,
  workspaceRoot: string,
): Promise<WorkspaceFile> {
  const result = await executeAtomQuery(
    appAtomRegistry,
    projectEnvironment.readFile({
      environmentId,
      input: { cwd: workspaceRoot, relativePath: WORKSPACE_FILE, allowMissing: true },
    }),
    { label: "Read workspace file", refresh: true, reportFailure: false, reportDefect: false },
  );
  if (result._tag === "Failure") throw saveError(failureText(result));
  if (result.value.exists === false) return { exists: false };
  return {
    exists: true,
    contents: result.value.contents,
    // A truncated read cannot be compared or rewritten; a link out of the root is not ours.
    writable: !result.value.truncated && result.value.readOnly !== true,
  };
}

export async function readWorkspaceSource(ref: WorkspaceRef): Promise<string | null> {
  const file = await readWorkspaceFile(ref.environmentId, ref.workspaceRoot);
  if (!file.exists) return null;
  if (!file.writable)
    throw saveError(m(msg("This workspace file is too large or cannot be edited.")));
  return file.contents;
}

/** Whether a folder already sits at `path`, asked of a folder the server already knows. */
async function pathIsTaken(
  environmentId: EnvironmentId,
  knownRoot: string,
  path: string,
): Promise<boolean> {
  const result = await executeAtomQuery(
    appAtomRegistry,
    projectEnvironment.readFile({
      environmentId,
      input: { cwd: knownRoot, relativePath: path, allowMissing: true },
    }),
    { label: "Check workspace folder", refresh: true, reportFailure: false, reportDefect: false },
  );
  if (result._tag === "Success") return result.value.exists !== false;
  // A directory reads as "not a file". Any other failure leaves the check to the server.
  const error: unknown = squashAtomCommandFailure(result);
  return (
    typeof error === "object" &&
    error !== null &&
    "failure" in error &&
    error.failure === "path_not_file"
  );
}

/** Compares the file with what the editor loaded, then writes it. The RPC has no atomic swap. */
async function writeWorkspaceFile(ref: WorkspaceRef, expected: string | null, contents: string) {
  const current = await readWorkspaceFile(ref.environmentId, ref.workspaceRoot);
  if ((current.exists ? current.contents : null) !== expected)
    throw saveError(
      m(msg("The workspace file changed on disk since it was loaded. Reopen it and try again.")),
      ref,
    );
  if (current.exists && !current.writable)
    throw saveError(m(msg("This workspace file cannot be written from here.")), ref);
  if (current.exists && current.contents === contents) return;
  const written = await runAtomCommand(
    appAtomRegistry,
    projectEnvironment.writeFile,
    {
      environmentId: ref.environmentId,
      input: { cwd: ref.workspaceRoot, relativePath: WORKSPACE_FILE, contents },
    },
    { label: "Save workspace file", reportFailure: false },
  );
  if (written._tag === "Failure")
    throw saveError(
      m(
        msg`The project was saved, but its workspace file was not: ${{ detail: failureText(written) }} Save again to finish.`,
      ),
      ref,
    );
}

export async function saveWorkspace(
  environmentId: EnvironmentId,
  scratchWorkspaceRoot: string,
  input: WorkspaceInput,
  existing?: { ref: WorkspaceRef; source: string | null },
): Promise<WorkspaceRef> {
  assertCanOperate(environmentId);
  const title = input.title.trim();
  if (!title) throw saveError(m(msg("Give the workspace a name.")));
  return existing
    ? updateWorkspace(environmentId, title, input, existing)
    : createWorkspace(environmentId, scratchWorkspaceRoot, title, input);
}

async function createWorkspace(
  environmentId: EnvironmentId,
  scratchWorkspaceRoot: string,
  title: string,
  input: WorkspaceInput,
): Promise<WorkspaceRef> {
  const projectId = newProjectId();
  const workspaceRoot = workspaceRootFor(scratchWorkspaceRoot, projectId);
  const trackedFolders = checkedWorkspaceFolders(workspaceRoot, input.folders);
  const projects = appAtomRegistry.get(environmentProjects.environmentProjectsAtom(environmentId));
  const rootKey = normalizeProjectPathForComparison(workspaceRoot);
  if (
    projects.some(
      (project) => normalizeProjectPathForComparison(project.workspaceRoot) === rootKey,
    ) ||
    (await pathIsTaken(environmentId, scratchWorkspaceRoot, workspaceRoot))
  )
    throw saveError(m(msg("A folder already exists for this workspace. Try again.")));

  const created = await runAtomCommand(
    appAtomRegistry,
    projectEnvironment.create,
    {
      environmentId,
      input: {
        projectId,
        title,
        workspaceRoot,
        createWorkspaceRootIfMissing: true,
        ...(trackedFolders.length > 0 ? { trackedFolders } : {}),
      },
    },
    { label: "Create workspace", reportFailure: false },
  );
  if (created._tag === "Failure") throw saveError(failureText(created));

  const ref: WorkspaceRef = {
    environmentId,
    projectId,
    workspaceRoot: created.value.workspaceRoot,
  };
  // Threads in a workspace run in its folders, not in a new worktree, unless the user changes it.
  const localMode = await runAtomCommand(
    appAtomRegistry,
    projectEnvironment.update,
    { environmentId, input: { projectId, defaultThreadEnvMode: "local" } },
    { label: "Set workspace thread mode", reportFailure: false },
  );
  if (localMode._tag === "Failure")
    throw saveError(
      m(
        msg`The workspace was created, but its threads may start in a worktree: ${{ detail: failureText(localMode) }} Save again to finish.`,
      ),
      ref,
    );
  try {
    await writeWorkspaceFile(ref, null, serializeWorkspace(input));
  } catch (cause) {
    if (isWorkspaceSaveError(cause)) throw saveError(cause.message, ref);
    throw cause;
  }
  return ref;
}

async function updateWorkspace(
  environmentId: EnvironmentId,
  title: string,
  input: WorkspaceInput,
  existing: { ref: WorkspaceRef; source: string | null },
): Promise<WorkspaceRef> {
  const { ref } = existing;
  if (ref.environmentId !== environmentId)
    throw saveError(m(msg("This workspace belongs to another environment.")));
  const project = appAtomRegistry.get(
    environmentProjects.projectAtom({ environmentId, projectId: ref.projectId }),
  );
  if (!project)
    throw saveError(
      m(msg("This workspace's project is not on this device yet, or was removed. Try again.")),
    );
  // Only a capsule's own folder gets a workspace file, never a project the user added.
  if (
    project.isScratch === true ||
    !isWorkspaceCapsule(project.workspaceRoot, project.id) ||
    normalizeProjectPathForComparison(project.workspaceRoot) !==
      normalizeProjectPathForComparison(ref.workspaceRoot)
  )
    throw saveError(m(msg("This project is not a capsule workspace, or now uses another folder.")));

  const desired = checkedWorkspaceFolders(project.workspaceRoot, input.folders);
  const desiredByKey = new Map(
    desired.map((folder) => [normalizeProjectPathForComparison(folder.path), folder]),
  );
  // Folders the server found inside the project's own folder are its to keep in step.
  const added = (project.trackedFolders ?? []).filter((folder) => folder.discovered !== true);
  const addedByKey = new Map(
    added.map((folder) => [normalizeProjectPathForComparison(folder.path), folder]),
  );
  // A renamed folder is untracked and tracked again in one update; its files are never touched.
  const untrackFolders = added
    .filter((folder) => {
      const next = desiredByKey.get(normalizeProjectPathForComparison(folder.path));
      return next === undefined || next.name !== folder.name;
    })
    .map((folder) => folder.path);
  const trackFolders = desired.filter((folder) => {
    const current = addedByKey.get(normalizeProjectPathForComparison(folder.path));
    return current === undefined || current.name !== folder.name;
  });

  // The file is checked before the project changes, so a stale editor changes nothing.
  const current = await readWorkspaceFile(environmentId, ref.workspaceRoot);
  if ((current.exists ? current.contents : null) !== existing.source)
    throw saveError(
      m(msg("The workspace file changed on disk since it was loaded. Reopen it and try again.")),
    );

  // Only what this editor owns changes; a workspace left without a mode gets the local default.
  const change = {
    ...(title === project.title ? {} : { title }),
    ...(project.defaultThreadEnvMode == null ? { defaultThreadEnvMode: "local" as const } : {}),
    ...(trackFolders.length > 0 ? { trackFolders } : {}),
    ...(untrackFolders.length > 0 ? { untrackFolders } : {}),
  };
  if (Object.keys(change).length > 0) {
    const updated = await runAtomCommand(
      appAtomRegistry,
      projectEnvironment.update,
      { environmentId, input: { projectId: ref.projectId, ...change } },
      { label: "Update workspace", reportFailure: false },
    );
    if (updated._tag === "Failure") throw saveError(failureText(updated), ref);
  }
  await writeWorkspaceFile(ref, existing.source, serializeWorkspace(input));
  return ref;
}
