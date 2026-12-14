import { scopedProjectKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId, ProjectId, ScopedProjectRef } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { BoxIcon, CheckIcon, PencilIcon, PlusIcon, SquarePenIcon } from "lucide-react";
import { useState } from "react";

import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { textDirection } from "~/textDirection";
import { ProjectFavicon } from "../../ProjectFavicon";
import { SidebarHeaderIconButton } from "../../sidebar/SidebarThreadHeader";
import { Button } from "../../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../../ui/select";
import { WorkspaceDialog } from "./WorkspaceDialog";
import { isWorkspaceCapsule, type WorkspaceRef } from "./workspaceModel";

type DialogTarget = {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId | null;
};

export interface CapsuleSidebarProps {
  readonly projects: readonly EnvironmentProject[];
  readonly projectGroups: readonly SidebarProjectSnapshot[];
  readonly primaryEnvironmentId: EnvironmentId | null;
  readonly connectedEnvironmentIds: readonly EnvironmentId[];
  readonly environmentLabelById: ReadonlyMap<EnvironmentId, string>;
  /** The sidebar's current project scope, so the capsule it shows reads as selected. */
  readonly projectScopeKeys: readonly string[];
  readonly onShowChats: (projectScopeKeys: readonly string[]) => void;
  readonly onNewChat: (projectRef: ScopedProjectRef) => void;
}

/**
 * Header button beside Projects. A capsule is an ordinary project, so its chats stay in the
 * native list; choosing one scopes that list to it instead of drawing a second thread list.
 */
export function CapsuleSidebar({
  projects,
  projectGroups,
  primaryEnvironmentId,
  connectedEnvironmentIds,
  environmentLabelById,
  projectScopeKeys,
  onShowChats,
  onNewChat,
}: CapsuleSidebarProps) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<DialogTarget | null>(null);
  const [picked, setPicked] = useState<EnvironmentId | null>(null);
  const createEnvironmentId =
    [picked, primaryEnvironmentId].find((id) => id && connectedEnvironmentIds.includes(id)) ??
    connectedEnvironmentIds[0] ??
    null;

  const capsules = projects
    .filter(
      (project) => !project.archivedAt && isWorkspaceCapsule(project.workspaceRoot, project.id),
    )
    .toSorted((left, right) => left.title.localeCompare(right.title));
  // Grouping settings can fold a capsule into a larger group; the sidebar scopes by group key.
  const groupKeyByProject: ReadonlyMap<string, string> =
    capsules.length === 0
      ? new Map()
      : new Map(
          projectGroups.flatMap((group) =>
            group.memberProjectRefs.map(
              (ref) => [scopedProjectKey(ref), group.projectKey] as const,
            ),
          ),
        );

  const openDialog = (target: DialogTarget) => {
    setOpen(false);
    setDialog(target);
  };

  const label = capsules.length > 0 ? gt`Capsules (${{ count: capsules.length }})` : gt`Capsules`;

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger render={<SidebarHeaderIconButton label={label} />}>
          <BoxIcon className="size-4" />
        </PopoverTrigger>
        <PopoverPopup
          align="start"
          padding="compact"
          width="sm"
          aria-label={gt`Capsules`}
          collisionAvoidance={{ side: "flip", align: "shift" }}
        >
          <div className="flex items-center justify-between gap-2 ps-1 pb-1">
            <span className="text-xs font-medium text-muted-foreground">{gt`Capsules`}</span>
            <Button
              size="xs"
              variant="ghost"
              disabled={createEnvironmentId === null}
              onClick={() => {
                if (createEnvironmentId === null) return;
                openDialog({ environmentId: createEnvironmentId, projectId: null });
              }}
            >
              <PlusIcon />
              {gt`New capsule`}
            </Button>
          </div>
          {connectedEnvironmentIds.length > 1 && createEnvironmentId ? (
            <div className="mb-1 flex">
              <Select value={createEnvironmentId} onValueChange={setPicked}>
                <SelectTrigger size="compact" aria-label={gt`Environment for new capsules`}>
                  <SelectValue>
                    {environmentLabelById.get(createEnvironmentId) ?? createEnvironmentId}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {connectedEnvironmentIds.map((id) => (
                    <SelectItem key={id} value={id}>
                      {environmentLabelById.get(id) ?? id}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
          ) : null}
          {capsules.length === 0 ? (
            <p className="px-1 py-3 text-xs text-muted-foreground">
              {gt`A capsule is a workspace with its own brief and chats. Create one to get started.`}
            </p>
          ) : (
            <ul
              className="flex max-h-[50dvh] flex-col gap-px overflow-y-auto"
              aria-label={gt`Capsules`}
            >
              {capsules.map((capsule) => {
                const projectRef = scopeProjectRef(capsule.environmentId, capsule.id);
                const groupKey = groupKeyByProject.get(scopedProjectKey(projectRef)) ?? null;
                const isShown =
                  groupKey !== null &&
                  projectScopeKeys.length === 1 &&
                  projectScopeKeys[0] === groupKey;
                return (
                  <li key={scopedProjectKey(projectRef)} className="flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={groupKey === null}
                      aria-pressed={isShown}
                      className="flex h-8 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-1.5 text-start text-sm outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default disabled:opacity-64 sm:h-7"
                      onClick={() => {
                        if (groupKey === null) return;
                        setOpen(false);
                        onShowChats(isShown ? [] : [groupKey]);
                      }}
                    >
                      <ProjectFavicon project={capsule} className="size-4 shrink-0" defer />
                      <span className="min-w-0 truncate" dir={textDirection(capsule.title)}>
                        {capsule.title}
                        {environmentLabelById.size > 1 ? (
                          <span className="ms-1 text-xs text-muted-foreground">
                            {environmentLabelById.get(capsule.environmentId)}
                          </span>
                        ) : null}
                      </span>
                      {isShown ? (
                        <CheckIcon className="ms-auto size-3.5 shrink-0 text-muted-foreground" />
                      ) : null}
                    </button>
                    <Button
                      size="icon-xs"
                      variant="ghost-muted"
                      aria-label={gt`New chat in ${{ capsule: capsule.title }}`}
                      title={gt`New chat`}
                      onClick={() => {
                        setOpen(false);
                        onNewChat(projectRef);
                      }}
                    >
                      <SquarePenIcon />
                    </Button>
                    <Button
                      size="icon-xs"
                      variant="ghost-muted"
                      aria-label={gt`Edit ${{ capsule: capsule.title }}`}
                      title={gt`Edit capsule`}
                      onClick={() =>
                        openDialog({ environmentId: capsule.environmentId, projectId: capsule.id })
                      }
                    >
                      <PencilIcon />
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </PopoverPopup>
      </Popover>
      {dialog ? (
        <WorkspaceDialog
          environmentId={dialog.environmentId}
          projectId={dialog.projectId}
          onClose={() => setDialog(null)}
          onSaved={(ref: WorkspaceRef) => {
            const created = dialog.projectId === null;
            setDialog(null);
            // Editing stays where the user is; a new capsule opens its first chat.
            if (created) onNewChat(scopeProjectRef(ref.environmentId, ref.projectId));
          }}
        />
      ) : null}
    </>
  );
}
