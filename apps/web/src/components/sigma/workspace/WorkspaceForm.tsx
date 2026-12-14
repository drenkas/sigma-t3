import { T, useGT, Var } from "gt-react";
import { CircleAlertIcon, FolderIcon, SearchIcon, XIcon } from "lucide-react";
import { useId, useState } from "react";

import { Alert, AlertDescription } from "../../ui/alert";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "../../ui/dialog";
import { Input } from "../../ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../../ui/input-group";
import { Label } from "../../ui/label";
import { MiddleTruncate } from "../../ui/middle-truncate";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../../ui/select";
import { Spinner } from "../../ui/spinner";
import { Textarea } from "../../ui/textarea";
import { CAPSULE_BRIEF_MAX_LENGTH, CAPSULE_TITLE_MAX_LENGTH } from "../capsules/capsuleFormat";
import type { WorkspaceInput } from "./workspaceModel";

const ROLE_MAX_LENGTH = 200;
const SEARCH_MIN_OPTIONS = 7;
const NO_TEAM = "";

interface FolderOption {
  name: string;
  path: string;
  unlisted: boolean;
}

export function WorkspaceForm(props: {
  initial: WorkspaceInput;
  projects: readonly { name: string; path: string }[];
  teams: readonly { id: string; name: string }[];
  editing: boolean;
  busy: boolean;
  error: string | null;
  onSave: (input: WorkspaceInput) => void;
  onCancel: () => void;
}) {
  const { initial, projects, teams, editing, busy, error, onSave, onCancel } = props;
  const gt = useGT();
  const id = useId();
  const [title, setTitle] = useState(initial.title);
  const [brief, setBrief] = useState(initial.brief);
  const [teamId, setTeamId] = useState(initial.teamId);
  const [selected, setSelected] = useState<readonly string[]>(() => [
    ...new Set(initial.folders.map((folder) => folder.path)),
  ]);
  // Roles survive unchecking, so a misclick does not lose typed text.
  const [roles, setRoles] = useState<Readonly<Record<string, string>>>(() =>
    Object.fromEntries(initial.folders.map((folder) => [folder.path, folder.role])),
  );
  const [query, setQuery] = useState("");

  const listed = new Set(projects.map((project) => project.path));
  // Saved folders that are no longer projects stay listed so they can be kept or removed.
  const options: FolderOption[] = [
    ...projects.map((project) => ({ ...project, unlisted: false })),
    ...initial.folders
      .filter(
        (folder, index, all) =>
          !listed.has(folder.path) && all.findIndex((f) => f.path === folder.path) === index,
      )
      .map((folder) => ({ name: folder.name, path: folder.path, unlisted: true })),
  ];
  const byPath = new Map(options.map((option) => [option.path, option]));
  const selectedSet = new Set(selected);
  const needle = query.trim().toLowerCase();
  const visible = needle
    ? options.filter(
        (option) =>
          option.name.toLowerCase().includes(needle) || option.path.toLowerCase().includes(needle),
      )
    : options;
  const unknownTeam = teamId !== null && !teams.some((team) => team.id === teamId);
  const trimmedTitle = title.trim();
  const canSubmit = !busy && trimmedTitle.length > 0 && (editing || selected.length > 0);

  const toggle = (path: string, checked: boolean) =>
    setSelected((current) =>
      checked ? [...current.filter((p) => p !== path), path] : current.filter((p) => p !== path),
    );

  const submit = () => {
    if (!canSubmit) return;
    onSave({
      title: trimmedTitle.replaceAll(/\p{Cc}/gu, " "),
      brief,
      teamId,
      folders: selected.flatMap((path) => {
        const option = byPath.get(path);
        if (!option) return [];
        return [{ name: option.name, path, role: (roles[path] ?? "").trim() }];
      }),
    });
  };

  const titleId = `${id}-title`;
  const briefId = `${id}-brief`;
  const briefHintId = `${id}-brief-hint`;
  const foldersLabelId = `${id}-folders`;
  const rolesLabelId = `${id}-roles`;
  const teamFieldId = `${id}-team`;
  const teamLabel =
    teamId === null
      ? gt({ context: "no team selected" })`No team`
      : (teams.find((team) => team.id === teamId)?.name ?? gt`Unknown team`);

  return (
    <form
      className="flex min-h-0 flex-col"
      aria-busy={busy}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>{editing ? <T>Edit capsule</T> : <T>New capsule</T>}</DialogTitle>
        <DialogDescription>
          <T>
            Agents in every chat in this capsule can work in the selected folders. Each chat’s
            permission mode still applies.
          </T>
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={titleId}>
            <T>Capsule name</T>
          </Label>
          <Input
            id={titleId}
            autoFocus
            required
            autoComplete="off"
            value={title}
            maxLength={CAPSULE_TITLE_MAX_LENGTH}
            placeholder={gt`e.g. Billing migration`}
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={briefId}>
            <T>Task brief</T>
          </Label>
          <Textarea
            id={briefId}
            rows={3}
            value={brief}
            maxLength={CAPSULE_BRIEF_MAX_LENGTH}
            aria-describedby={briefHintId}
            placeholder={gt`Goal, constraints, decisions, and what is left to do.`}
            onChange={(event) => setBrief(event.target.value)}
          />
          <p id={briefHintId} className="text-muted-foreground text-xs">
            <T>Markdown. Shared with every chat in this capsule.</T>
          </p>
        </div>

        <div role="group" aria-labelledby={foldersLabelId} className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <span id={foldersLabelId} className="font-medium text-sm">
              <T>Projects</T>
            </span>
            {selected.length > 0 ? (
              <span className="text-muted-foreground text-xs tabular-nums" aria-live="polite">
                <T>
                  <Var>{selected.length}</Var> selected
                </T>
              </span>
            ) : null}
          </div>
          {options.length >= SEARCH_MIN_OPTIONS ? (
            <InputGroup>
              <InputGroupAddon>
                <SearchIcon aria-hidden />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                value={query}
                aria-label={gt`Search projects`}
                placeholder={gt`Search projects`}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  // Escape clears the filter instead of closing the dialog.
                  if (event.key === "Escape" && query) {
                    event.preventDefault();
                    event.stopPropagation();
                    setQuery("");
                  }
                }}
              />
            </InputGroup>
          ) : null}
          {options.length === 0 ? (
            <p className="rounded-lg border border-dashed px-3 py-4 text-center text-muted-foreground text-sm">
              <T>No projects in this environment yet.</T>
            </p>
          ) : visible.length === 0 ? (
            <p className="rounded-lg border border-dashed px-3 py-4 text-center text-muted-foreground text-sm">
              <T>
                No projects match “<Var>{query.trim()}</Var>”.
              </T>
            </p>
          ) : (
            <ul className="flex max-h-52 flex-col overflow-y-auto rounded-lg border p-1">
              {visible.map((option) => (
                <li key={option.path}>
                  <label className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-accent/50 has-focus-visible:bg-accent/50">
                    <Checkbox
                      checked={selectedSet.has(option.path)}
                      onCheckedChange={(checked) => toggle(option.path, checked)}
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm">{option.name}</span>
                      <span className="flex min-w-0 text-muted-foreground text-xs">
                        <MiddleTruncate value={option.path} />
                      </span>
                    </span>
                    {option.unlisted ? (
                      <Badge variant="warning" size="sm">
                        {gt({ context: "folder is no longer a project" })`Not a project`}
                      </Badge>
                    ) : null}
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>

        {selected.length > 0 ? (
          <div role="group" aria-labelledby={rolesLabelId} className="flex flex-col gap-1.5">
            <span id={rolesLabelId} className="font-medium text-sm">
              <T>Role of each project</T>{" "}
              <span className="font-normal text-muted-foreground">
                {gt({ context: "field is not required" })`(optional)`}
              </span>
            </span>
            <ul className="flex flex-col gap-1.5">
              {selected.map((path) => {
                const option = byPath.get(path);
                if (!option) return null;
                return (
                  <li key={path} className="flex items-center gap-2">
                    <FolderIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                    <span className="w-24 shrink-0 truncate text-sm sm:w-36">{option.name}</span>
                    <Input
                      className="min-w-0 flex-1"
                      size="sm"
                      value={roles[path] ?? ""}
                      maxLength={ROLE_MAX_LENGTH}
                      aria-label={gt`Role of ${{ name: option.name }}`}
                      placeholder={gt`e.g. API contract, checkout UI`}
                      onChange={(event) => {
                        const role = event.target.value;
                        setRoles((current) => ({ ...current, [path]: role }));
                      }}
                    />
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost-muted"
                      aria-label={gt`Remove ${{ name: option.name }}`}
                      onClick={() => toggle(path, false)}
                    >
                      <XIcon />
                    </Button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={teamFieldId}>
            <T>Team</T>{" "}
            <span className="font-normal text-muted-foreground">
              {gt({ context: "field is not required" })`(optional)`}
            </span>
          </Label>
          <Select
            value={teamId ?? NO_TEAM}
            onValueChange={(value) => setTeamId(value ? value : null)}
          >
            <SelectTrigger id={teamFieldId} disabled={teams.length === 0 && teamId === null}>
              <SelectValue>{teamLabel}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value={NO_TEAM}>
                {gt({ context: "no team selected" })`No team`}
              </SelectItem>
              {unknownTeam ? <SelectItem value={teamId}>{gt`Unknown team`}</SelectItem> : null}
              {teams.map((team) => (
                <SelectItem key={team.id} value={team.id}>
                  {team.name}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
          {teams.length === 0 && teamId === null ? (
            <p className="text-muted-foreground text-xs">
              <T>No saved teams yet.</T>
            </p>
          ) : null}
        </div>

        {error ? (
          <Alert variant="error" size="compact">
            <CircleAlertIcon aria-hidden />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </DialogPanel>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
          {gt({ context: "verb, discards edits" })`Cancel`}
        </Button>
        <Button type="submit" disabled={!canSubmit}>
          {busy ? <Spinner aria-hidden /> : null}
          {editing ? <T>Save changes</T> : <T>Create capsule</T>}
        </Button>
      </DialogFooter>
    </form>
  );
}
