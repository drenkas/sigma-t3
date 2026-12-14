import {
  AuthFilesystemWriteScope,
  AuthOrchestrationOperateScope,
  type EnvironmentId,
  type ProjectId,
} from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { LayersIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { useProjects, useServerConfigs } from "~/state/entities";
import { useEnvironmentScope } from "~/state/session";
import { Button } from "../../ui/button";
import { Dialog, DialogDescription, DialogHeader, DialogPopup, DialogTitle } from "../../ui/dialog";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { listTeamProfiles } from "../teams/teams";
import { WorkspaceForm } from "./WorkspaceForm";
import { readWorkspaceSource, saveWorkspace, isWorkspaceSaveError } from "./workspaceActions";
import { rememberTeam } from "./workspaceContext";
import {
  isWorkspaceCapsule,
  workspaceInput,
  type WorkspaceInput,
  type WorkspaceRef,
} from "./workspaceModel";

export function WorkspaceDialog({
  environmentId,
  projectId,
  onSaved,
  onClose,
}: {
  environmentId: EnvironmentId;
  projectId: ProjectId | null;
  onSaved: (ref: WorkspaceRef) => void;
  onClose: () => void;
}) {
  const gt = useGT();
  const config = useServerConfigs().get(environmentId);
  const root = config?.newProjectsRoot ?? config?.scratchWorkspaceRoot;
  const projects = useProjects().filter((project) => project.environmentId === environmentId);
  const project = projects.find((candidate) => candidate.id === projectId);
  const canWrite = useEnvironmentScope(environmentId, AuthFilesystemWriteScope);
  const canOperate = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<WorkspaceRef | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<{
    initial: WorkspaceInput;
    source: string | null;
    revision?: string;
  } | null>(
    projectId === null
      ? { initial: { title: "", brief: "", folders: [], teamId: null }, source: null }
      : null,
  );
  const canEdit = project && isWorkspaceCapsule(project.workspaceRoot, project.id);
  const failure = gt`Could not open this capsule.`;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- read the server's Markdown once per editor session
  useEffect(() => {
    if (!project || !canEdit || loaded) return;
    let active = true;
    const ref = { environmentId, projectId: project.id, workspaceRoot: project.workspaceRoot };
    void readWorkspaceSource(ref)
      .then((source) => {
        if (!active) return;
        const initial = workspaceInput(source, {
          title: project.title,
          folders: project.trackedFolders ?? [],
        });
        setLoaded({ initial, source, revision: project.updatedAt });
        rememberTeam(ref, initial.teamId);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : failure);
      });
    return () => {
      active = false;
    };
  }, [project, environmentId, canEdit, loaded, failure]);

  const unavailable =
    !canWrite || !canOperate
      ? gt`Editing capsules requires permission to manage projects and write files.`
      : !root && !projectId
        ? gt`This server does not provide a folder for new capsules.`
        : projectId && !canEdit
          ? failure
          : null;
  const save = async (input: WorkspaceInput) => {
    if (!loaded || busy || unavailable) return;
    if (project && loaded.revision !== project.updatedAt) {
      setError(gt`The project changed. Reopen this capsule before saving.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const ref = await saveWorkspace(
        environmentId,
        root ?? "",
        input,
        project
          ? {
              ref: { environmentId, projectId: project.id, workspaceRoot: project.workspaceRoot },
              source: loaded.source,
            }
          : created
            ? { ref: created, source: null }
            : undefined,
      );
      rememberTeam(ref, input.teamId);
      onSaved(ref);
    } catch (cause) {
      if (!projectId && isWorkspaceSaveError(cause) && cause.ref) setCreated(cause.ref);
      setError(cause instanceof Error ? cause.message : gt`Could not save this capsule.`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogPopup className="sm:max-w-xl">
        {!loaded || unavailable ? (
          <DialogHeader>
            <DialogTitle>
              <T>Capsule</T>
            </DialogTitle>
            <DialogDescription>{unavailable ?? error ?? gt`Loading capsule…`}</DialogDescription>
          </DialogHeader>
        ) : (
          <WorkspaceForm
            initial={loaded.initial}
            projects={projects
              .filter(
                (p) => !p.archivedAt && !p.isScratch && !isWorkspaceCapsule(p.workspaceRoot, p.id),
              )
              .map((p) => ({ name: p.title, path: p.workspaceRoot }))}
            teams={listTeamProfiles(environmentId)}
            busy={busy}
            editing={projectId !== null}
            error={
              error ??
              (project && loaded.source === null
                ? gt`CAPSULE.md is missing. Save to recreate it.`
                : null)
            }
            onSave={(input) => void save(input)}
            onCancel={onClose}
          />
        )}
      </DialogPopup>
    </Dialog>
  );
}

export function WorkspaceControl(props: WorkspaceRef) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const { environmentId, projectId, workspaceRoot } = props;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- show the capsule team before the first send, which rechecks the file
  useEffect(() => {
    let active = true;
    const ref = { environmentId, projectId, workspaceRoot };
    void readWorkspaceSource(ref)
      .then((source) => {
        if (active) rememberTeam(ref, workspaceInput(source, { title: "", folders: [] }).teamId);
      })
      .catch(() => {
        if (active) rememberTeam(ref, null);
      });
    return () => {
      active = false;
    };
  }, [environmentId, projectId, workspaceRoot]);
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={gt`Edit capsule`}
              onClick={() => setOpen(true)}
            />
          }
        >
          <LayersIcon />
        </TooltipTrigger>
        <TooltipPopup side="top">
          <T>Edit capsule</T>
        </TooltipPopup>
      </Tooltip>
      {open ? (
        <WorkspaceDialog
          environmentId={environmentId}
          projectId={projectId}
          onSaved={() => setOpen(false)}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
