import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  AuthFilesystemWriteScope,
  type EnvironmentId,
  type ProjectId,
  type ThreadGroup,
  type ThreadId,
} from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { part, plural, T, useGT, Var } from "gt-react";
import { ClipboardCheckIcon, ClipboardListIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { randomUUID } from "~/lib/utils";
import { useQuietThreadShells } from "~/state/entities";
import { useEnvironmentScope } from "~/state/session";
import { buildThreadRouteParams } from "~/threadRoutes";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../../ui/dialog";
import { Input } from "../../ui/input";
import { Label } from "../../ui/label";
import { Textarea } from "../../ui/textarea";
import { toastManager } from "../../ui/toast";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { listTeamProfiles } from "../teams/teams";
import {
  CAPSULE_BRIEF_MAX_LENGTH,
  CAPSULE_DIRECTORY,
  CAPSULE_TITLE_MAX_LENGTH,
  type Capsule,
  type CapsuleFields,
  selectActiveCapsule,
} from "./capsuleFormat";
import {
  shouldLoadCapsules,
  loadProjectCapsules,
  saveCapsule,
  useProjectCapsules,
} from "./capsules";

interface CapsuleControlProps {
  environmentId: EnvironmentId;
  projectId: ProjectId | null;
  threadId: ThreadId;
  workspaceRoot: string | null;
  group: ThreadGroup | null;
}

type EditableFields = Omit<CapsuleFields, "updatedAt">;

function editableFields(capsule: Capsule): EditableFields {
  return {
    id: capsule.id,
    title: capsule.title,
    status: capsule.status,
    threadIds: capsule.threadIds,
    group: capsule.group,
    teamId: capsule.teamId,
    brief: capsule.brief,
    extraHeaderLines: capsule.extraHeaderLines,
  };
}

export function CapsuleControl(props: CapsuleControlProps) {
  const { environmentId, projectId, threadId, workspaceRoot, group } = props;
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const project = useProjectCapsules(environmentId, projectId);
  const ready = projectId !== null && workspaceRoot !== null;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads the project's capsule files once so sends can include the active brief
  useEffect(() => {
    if (projectId === null || workspaceRoot === null) return;
    if (!shouldLoadCapsules(environmentId, projectId)) return;
    void loadProjectCapsules(environmentId, projectId, workspaceRoot);
  }, [environmentId, projectId, workspaceRoot]);

  const active = project
    ? selectActiveCapsule(project.capsules, threadId, group?.id ?? null)
    : null;
  const label = !ready
    ? gt`Task capsules need a project folder`
    : active
      ? gt`Task: ${{ title: active.title }}`
      : gt`Task capsules`;

  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={label}
              disabled={!ready}
              onClick={() => {
                if (!ready) return;
                setOpen(true);
                void loadProjectCapsules(environmentId, projectId, workspaceRoot);
              }}
            />
          }
        >
          {active ? <ClipboardCheckIcon /> : <ClipboardListIcon />}
        </TooltipTrigger>
        <TooltipPopup side="top">{label}</TooltipPopup>
      </Tooltip>
      {open && ready ? (
        <CapsuleDialog
          environmentId={environmentId}
          projectId={projectId}
          threadId={threadId}
          workspaceRoot={workspaceRoot}
          group={group}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

function CapsuleDialog(props: {
  environmentId: EnvironmentId;
  projectId: ProjectId;
  threadId: ThreadId;
  workspaceRoot: string;
  group: ThreadGroup | null;
  onClose: () => void;
}) {
  const { environmentId, projectId, threadId, workspaceRoot, group, onClose } = props;
  const gt = useGT();
  const project = useProjectCapsules(environmentId, projectId);
  const canWrite = useEnvironmentScope(environmentId, AuthFilesystemWriteScope);
  const [editing, setEditing] = useState<Capsule | "new" | null>(null);
  const [busy, setBusy] = useState(false);

  const capsules = project?.capsules ?? [];
  const active = selectActiveCapsule(capsules, threadId, group?.id ?? null);
  const ordered = capsules.toSorted(
    (a, b) =>
      Number(b.id === active?.id) - Number(a.id === active?.id) ||
      Number(a.status === "closed") - Number(b.status === "closed") ||
      b.updatedAt.localeCompare(a.updatedAt),
  );
  const reload = () => void loadProjectCapsules(environmentId, projectId, workspaceRoot);

  const save = async (previous: Capsule | null, fields: EditableFields): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    try {
      await saveCapsule({ environmentId, projectId, cwd: workspaceRoot, previous, fields });
      return true;
    } catch (error) {
      toastManager.add({
        type: "error",
        title: gt`Could not save task`,
        description: error instanceof Error ? error.message : gt`Please try again.`,
      });
      reload();
      return false;
    } finally {
      setBusy(false);
    }
  };
  const update = (capsule: Capsule, change: Partial<EditableFields>) =>
    void save(capsule, { ...editableFields(capsule), ...change });

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogPopup className="sm:max-w-xl">
        {editing ? (
          <CapsuleEditor
            key={editing === "new" ? "new" : editing.path}
            environmentId={environmentId}
            threadId={threadId}
            group={group}
            capsule={editing === "new" ? null : editing}
            busy={busy}
            canWrite={canWrite}
            onCancel={() => setEditing(null)}
            onSave={async (previous, fields) => {
              if (await save(previous, fields)) setEditing(null);
            }}
          />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>
                <T>Task capsules</T>
              </DialogTitle>
              <DialogDescription>
                <T>
                  Tasks live in{" "}
                  <code>
                    <Var>{CAPSULE_DIRECTORY}</Var>
                  </code>{" "}
                  as Markdown. The active brief accompanies your first message and any updates.
                </T>
              </DialogDescription>
            </DialogHeader>
            <DialogPanel>
              {!canWrite ? (
                <p className="text-muted-foreground text-xs">
                  <T>This connection cannot write files, so tasks are read-only here.</T>
                </p>
              ) : null}
              {project?.status === "error" ? (
                <p className="text-destructive-foreground text-sm">
                  <T>
                    Could not load tasks: <Var>{project.error}</Var>
                  </T>
                </p>
              ) : null}
              {project?.status === "loading" && capsules.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  <T>Loading tasks…</T>
                </p>
              ) : null}
              {project?.status === "ready" && capsules.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  <T>No tasks in this project yet.</T>
                </p>
              ) : null}
              <div className="flex flex-col gap-3">
                {ordered.map((capsule) => {
                  const linked = capsule.threadIds.includes(threadId);
                  return (
                    <div key={capsule.path} className="flex flex-col gap-2 rounded-md border p-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="min-w-0 flex-1 truncate font-medium text-sm">
                          {capsule.title}
                        </span>
                        {capsule.id === active?.id ? (
                          <Badge variant="info">
                            <T>Sent with messages</T>
                          </Badge>
                        ) : null}
                        {capsule.status === "closed" ? (
                          <Badge variant="secondary">{gt({ context: "task state" })`Closed`}</Badge>
                        ) : null}
                      </div>
                      {capsule.brief ? (
                        <p className="line-clamp-3 whitespace-pre-wrap text-muted-foreground text-xs">
                          {capsule.brief}
                        </p>
                      ) : null}
                      <LinkedChats
                        environmentId={environmentId}
                        capsule={capsule}
                        currentThreadId={threadId}
                        onNavigate={onClose}
                      />
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={busy || !canWrite}
                          onClick={() => setEditing(capsule)}
                        >
                          {gt({ context: "verb, edits a task" })`Edit`}
                        </Button>
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={busy || !canWrite}
                          onClick={() =>
                            update(capsule, {
                              threadIds: linked
                                ? capsule.threadIds.filter((id) => id !== threadId)
                                : [...capsule.threadIds, threadId],
                            })
                          }
                        >
                          {linked ? gt`Detach this chat` : gt`Link this chat`}
                        </Button>
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={busy || !canWrite}
                          onClick={() =>
                            update(capsule, {
                              status: capsule.status === "open" ? "closed" : "open",
                            })
                          }
                        >
                          {capsule.status === "open"
                            ? gt({ context: "verb, closes a task" })`Close`
                            : gt({ context: "verb, reopens a task" })`Reopen`}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </DialogPanel>
            <DialogFooter>
              <Button variant="outline" disabled={project?.status === "loading"} onClick={reload}>
                {gt({ context: "verb, reads task files again" })`Reload`}
              </Button>
              <Button disabled={busy || !canWrite} onClick={() => setEditing("new")}>
                <T>New task</T>
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogPopup>
    </Dialog>
  );
}

function CapsuleEditor(props: {
  environmentId: EnvironmentId;
  threadId: ThreadId;
  group: ThreadGroup | null;
  capsule: Capsule | null;
  busy: boolean;
  canWrite: boolean;
  onCancel: () => void;
  onSave: (previous: Capsule | null, fields: EditableFields) => Promise<void>;
}) {
  const { environmentId, threadId, group, capsule, busy, canWrite, onCancel, onSave } = props;
  const gt = useGT();
  const [title, setTitle] = useState(capsule?.title ?? "");
  const [brief, setBrief] = useState(capsule?.brief ?? "");
  // The group offered is the one the task already shares, else this chat's group.
  const offeredGroup = capsule?.group ?? group;
  const [shareWithGroup, setShareWithGroup] = useState(
    capsule ? capsule.group !== null : group !== null,
  );
  const [teamId, setTeamId] = useState<string | null>(capsule?.teamId ?? null);
  const teams = listTeamProfiles(environmentId);
  const unknownTeam = teamId !== null && !teams.some((team) => team.id === teamId);

  const submit = () => {
    const trimmed = title.trim();
    if (busy || !canWrite || !trimmed) return;
    void onSave(capsule, {
      id: capsule?.id ?? randomUUID(),
      title: trimmed.replaceAll(/\p{Cc}/gu, " "),
      status: capsule?.status ?? "open",
      threadIds: capsule?.threadIds ?? [threadId],
      group: shareWithGroup && offeredGroup ? offeredGroup : null,
      teamId,
      brief,
      extraHeaderLines: capsule?.extraHeaderLines ?? [],
    });
  };

  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>{capsule ? <T>Edit task</T> : <T>New task</T>}</DialogTitle>
        {capsule ? (
          <DialogDescription>
            <code>{capsule.path}</code>
          </DialogDescription>
        ) : (
          <DialogDescription>
            <T>The task is linked to this chat. Other chats can link to it later.</T>
          </DialogDescription>
        )}
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="sigma-capsule-title">
            <T>Title</T>
          </Label>
          <Input
            id="sigma-capsule-title"
            autoFocus
            value={title}
            maxLength={CAPSULE_TITLE_MAX_LENGTH}
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="sigma-capsule-brief">
            <T>Brief</T>
          </Label>
          <Textarea
            id="sigma-capsule-brief"
            rows={10}
            value={brief}
            maxLength={CAPSULE_BRIEF_MAX_LENGTH}
            placeholder={gt`Goal, constraints, decisions, and what is left to do. Markdown.`}
            onChange={(event) => setBrief(event.target.value)}
          />
        </div>
        {offeredGroup ? (
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={shareWithGroup}
              onCheckedChange={(checked) => setShareWithGroup(checked)}
            />
            <T>
              Share with every chat in the group <Var>{offeredGroup.name}</Var>
            </T>
          </label>
        ) : null}
        {teams.length > 0 || unknownTeam ? (
          <div className="flex flex-col gap-1.5">
            <span className="font-medium text-sm">
              <T>Team</T>
            </span>
            <div className="flex flex-wrap gap-1.5">
              <Button
                type="button"
                size="xs"
                variant={teamId === null ? "default" : "outline"}
                onClick={() => setTeamId(null)}
              >
                {gt({ context: "no team selected" })`None`}
              </Button>
              {teams.map((team) => (
                <Button
                  key={team.id}
                  type="button"
                  size="xs"
                  variant={teamId === team.id ? "default" : "outline"}
                  onClick={() => setTeamId(team.id)}
                >
                  {team.name}
                </Button>
              ))}
              {unknownTeam ? (
                <Button type="button" size="xs" variant="default" disabled>
                  {gt`Unknown team`}
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </DialogPanel>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
          {gt({ context: "verb, discards edits" })`Cancel`}
        </Button>
        <Button type="submit" disabled={busy || !canWrite || !title.trim()}>
          {gt({ context: "verb, writes the task file" })`Save`}
        </Button>
      </DialogFooter>
    </form>
  );
}

function LinkedChats(props: {
  environmentId: EnvironmentId;
  capsule: Capsule;
  currentThreadId: ThreadId;
  onNavigate: () => void;
}) {
  const { environmentId, capsule, currentThreadId, onNavigate } = props;
  const gt = useGT();
  const navigate = useNavigate();
  const shells = useQuietThreadShells();
  const linked = shells.filter(
    (shell) =>
      shell.environmentId === environmentId &&
      shell.deletedAt === null &&
      (capsule.threadIds.includes(shell.id) ||
        (capsule.group !== null && shell.group?.id === capsule.group.id)),
  );
  const missing = capsule.threadIds.filter((id) => !linked.some((shell) => shell.id === id));
  if (linked.length === 0 && missing.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-muted-foreground text-xs">
        <T>Chats:</T>
      </span>
      {linked.map((shell) => (
        <Button
          key={shell.id}
          size="xs"
          variant="ghost"
          disabled={shell.id === currentThreadId}
          onClick={() => {
            onNavigate();
            void navigate({
              to: "/$environmentId/$threadId",
              params: buildThreadRouteParams(scopeThreadRef(environmentId, shell.id)),
            });
          }}
        >
          {shell.id === currentThreadId ? gt`${{ title: shell.title }} (this chat)` : shell.title}
        </Button>
      ))}
      {missing.length > 0 ? (
        <span className="text-muted-foreground text-xs">
          {gt`${plural(
            { count: missing.length },
            {
              one: part`${{ count: missing.length }} unavailable chat`,
              other: part`${{ count: missing.length }} unavailable chats`,
            },
          )}`}
        </span>
      ) : null}
    </div>
  );
}
