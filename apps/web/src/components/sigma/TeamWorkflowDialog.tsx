import type { EnvironmentId } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { ArrowDownIcon, ArrowUpIcon, NetworkIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "../ui/switch";
import { profileIsActive, readTeamsStore } from "./teams/teams";
import { teamWorkflowDraft, teamWorkflowSteps } from "./teamWorkflow";

export function TeamWorkflowDialog({
  environmentId,
  files,
  onDraft,
}: {
  environmentId: EnvironmentId;
  files: readonly { name: string }[];
  onDraft: (file: string, source: string) => void;
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const [profiles, setProfiles] = useState<ReturnType<typeof readTeamsStore>["profiles"]>([]);
  const [profileId, setProfileId] = useState("");
  const [name, setName] = useState("");
  const [confirm, setConfirm] = useState(true);
  const [steps, setSteps] = useState<ReturnType<typeof teamWorkflowSteps>>([]);
  const file = name + ".ts";
  const exists = files.some((candidate) => candidate.name.toLowerCase() === file.toLowerCase());
  const valid = /^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,63}$/.test(name);
  const move = (index: number, by: number) => {
    const ordered = [...steps];
    ordered.splice(index + by, 0, ...ordered.splice(index, 1));
    setSteps(ordered);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          const teams = readTeamsStore(environmentId).profiles.filter(profileIsActive);
          setProfiles(teams);
          setProfileId(teams[0]?.id ?? "");
          setSteps(teams[0] ? teamWorkflowSteps(teams[0]) : []);
          setName("");
        }
        setOpen(next);
      }}
    >
      <DialogTrigger render={<Button size="sm" variant="outline" />}>
        <NetworkIcon />
        <T>From team</T>
      </DialogTrigger>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>
            <T>Team workflow</T>
          </DialogTitle>
          <DialogDescription>
            {profiles.length === 0 ? (
              <T>Save a team with at least one model in the chat composer first.</T>
            ) : (
              <T>
                Each agent works in the project folder in order and receives earlier results. Review
                the draft before saving. Supply project and task when starting a run.
              </T>
            )}
          </DialogDescription>
        </DialogHeader>
        {profiles.length > 0 ? (
          <>
            <DialogPanel>
              <div className="grid gap-3 text-sm">
                <Input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder={gt`Workflow name`}
                  aria-label={gt`Workflow name`}
                />
                {exists || (name && !valid) ? (
                  <p role="alert" className="text-xs text-destructive-foreground">
                    {exists ? (
                      <T>That file already exists.</T>
                    ) : (
                      <T>Use up to 64 letters, numbers, dashes or underscores.</T>
                    )}
                  </p>
                ) : null}
                <Select
                  value={profileId}
                  onValueChange={(id) => {
                    const profile = profiles.find((candidate) => candidate.id === id);
                    if (!profile) return;
                    setProfileId(profile.id);
                    setSteps(teamWorkflowSteps(profile));
                  }}
                >
                  <SelectTrigger aria-label={gt`Team`}>
                    <SelectValue>{profiles.find((p) => p.id === profileId)?.name}</SelectValue>
                  </SelectTrigger>
                  <SelectPopup>
                    {profiles.map((profile) => (
                      <SelectItem key={profile.id} value={profile.id}>
                        {profile.name}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
                <ol className="divide-y rounded-lg border px-3">
                  {steps.map((step, index) => (
                    <li key={step.name} className="flex items-center gap-2 py-2">
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {index + 1}
                      </span>
                      <span className="min-w-0 flex-1 truncate">
                        {step.label}{" "}
                        <span className="text-xs text-muted-foreground">{step.name}</span>
                      </span>
                      <Button
                        size="icon-xs"
                        variant="ghost-muted"
                        disabled={index === 0}
                        onClick={() => move(index, -1)}
                        aria-label={gt`Move ${{ step: step.name }} up`}
                      >
                        <ArrowUpIcon />
                      </Button>
                      <Button
                        size="icon-xs"
                        variant="ghost-muted"
                        disabled={index === steps.length - 1}
                        onClick={() => move(index, 1)}
                        aria-label={gt`Move ${{ step: step.name }} down`}
                      >
                        <ArrowDownIcon />
                      </Button>
                    </li>
                  ))}
                </ol>
                {steps.length > 1 ? (
                  <label className="flex items-center justify-between gap-2">
                    <T>Ask before each next step</T>
                    <Switch checked={confirm} onCheckedChange={setConfirm} />
                  </label>
                ) : null}
              </div>
            </DialogPanel>
            <DialogFooter>
              <Button
                disabled={!valid || exists || steps.length === 0}
                onClick={() => {
                  setOpen(false);
                  onDraft(file, teamWorkflowDraft(name, steps, confirm && steps.length > 1));
                }}
              >
                <T>Review draft</T>
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogPopup>
    </Dialog>
  );
}
