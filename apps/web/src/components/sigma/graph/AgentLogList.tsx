import type { ThreadId } from "@t3tools/contracts";
import { msg, part, plural, T, useGT, useMessages, Var } from "gt-react";
import {
  ArrowLeftRightIcon,
  BotIcon,
  ChevronRightIcon,
  GitCommitHorizontalIcon,
  MessageSquareIcon,
  ShieldQuestionIcon,
} from "lucide-react";
import { useState } from "react";
import type { MessageResolver } from "~/i18n/messages";
import { cn } from "~/lib/utils";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";

import { useClientSettings } from "../../../hooks/useSettings";
import { formatDayAwareTimestamp, formatFullTimestamp } from "../../../timestampFormat";
import { AgentElapsed } from "../../chat/AgentElapsed";
import { threadRelationshipStatusLabel } from "../../chat/ThreadRelationshipIcon";
import { elapsedStatusOf, type AgentLogEntry } from "./agentGraphModel";

type RequestEntry = Extract<AgentLogEntry, { kind: "request" }>;

function requestLabel(kind: RequestEntry["requestKind"], resolve: MessageResolver) {
  switch (kind) {
    case "command":
      return resolve(msg("Command approval"));
    case "file-read":
      return resolve(msg("File read approval"));
    case "file-change":
      return resolve(msg("File change approval"));
    case "permission":
      return resolve(msg("Permission request"));
    case "mcp-elicitation":
      return resolve(msg("MCP server request"));
    case "user_input":
      return resolve(msg("Question for you"));
    case "dynamic_tool_call":
      return resolve(msg("Tool call"));
    case "auth_refresh":
      return resolve(msg("Sign-in refresh"));
    default:
      return resolve(msg("Request"));
  }
}

function requestOutcome(entry: RequestEntry, resolve: MessageResolver) {
  switch (entry.decision) {
    case "accept":
      return resolve(msg({ context: "approval outcome" })`Approved`);
    case "acceptForSession":
      return resolve(msg({ context: "approval outcome" })`Approved for session`);
    case "acceptAlways":
      return resolve(msg({ context: "approval outcome" })`Always approved`);
    case "decline":
      return resolve(msg({ context: "approval outcome" })`Declined`);
    case "cancel":
      return resolve(msg({ context: "approval outcome" })`Cancelled`);
  }
  switch (entry.status) {
    case "pending":
      return resolve(msg({ context: "request status" })`Waiting`);
    case "resolved":
      return resolve(msg({ context: "request status" })`Answered`);
    case "expired":
      return resolve(msg({ context: "request status" })`Expired`);
    default:
      return resolve(msg({ context: "request status" })`Cancelled`);
  }
}

const FAILED = new Set(["failed", "error", "cancelled", "interrupted", "expired"]);

/** Newest first; a row with a prompt or a reply expands in place to show more of it. */
export function AgentLogList(props: {
  readonly entries: ReadonlyArray<AgentLogEntry>;
  readonly total: number;
  readonly nowMs: number;
  readonly onOpenThread?: ((threadId: ThreadId) => void) | undefined;
}) {
  const gt = useGT();
  const m = useMessages();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  if (props.entries.length === 0) {
    return (
      <p className="px-1 py-3 text-xs text-muted-foreground">
        <T>No recorded activity yet.</T>
      </p>
    );
  }
  const toggle = (id: string) =>
    setExpanded((old) => {
      const next = new Set(old);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <>
      <ol aria-label={gt`Execution log`} className="m-0 list-none space-y-0.5 p-0">
        {props.entries.map((entry) => {
          const time = formatDayAwareTimestamp(
            entry.at,
            timestampFormat,
            props.nowMs,
            undefined,
            m,
          );
          const fullTime = formatFullTimestamp(entry.at, timestampFormat);
          const failed = FAILED.has(entry.status);
          const open = expanded.has(entry.id);
          let icon = MessageSquareIcon;
          let label: string;
          let status = threadRelationshipStatusLabel(entry.status, m);
          let body: string | null = null;
          let secondary: string | null = null;
          let timing: { startedAt: string | null; completedAt: string | null } | null = null;
          let link: ThreadId | null = null;
          switch (entry.kind) {
            case "run":
              label = gt`Turn ${{ ordinal: entry.ordinal }}`;
              secondary = entry.model;
              body = entry.prompt;
              timing = entry;
              break;
            case "subagent":
              icon = BotIcon;
              label = entry.title
                ? gt`Subagent ${{ title: entry.title }}`
                : gt({ context: "log entry" })`Subagent`;
              body = entry.result;
              timing = entry;
              link = entry.childThreadId;
              break;
            case "request":
              icon = ShieldQuestionIcon;
              label = requestLabel(entry.requestKind, m);
              status = requestOutcome(entry, m);
              break;
            case "checkpoint": {
              const count = entry.files;
              icon = GitCommitHorizontalIcon;
              label = gt({ context: "log entry, a saved snapshot of the files" })`Checkpoint`;
              secondary = gt`${plural(
                { count },
                {
                  "=0": "No file changes",
                  one: part`${{ count }} file changed`,
                  other: part`${{ count }} files changed`,
                },
              )}`;
              status = "";
              break;
            }
            case "transfer":
              icon = ArrowLeftRightIcon;
              label = entry.outgoing ? gt`Context sent` : gt`Context received`;
              body = entry.error;
              link = entry.otherThreadId;
              break;
          }
          const reply = entry.kind === "run" ? entry.reply : null;
          const expandable = body !== null || reply !== null;
          const Icon = icon;
          return (
            <li key={`${entry.kind}:${entry.id}`} className="rounded-md hover:bg-accent/50">
              <div className="flex min-w-0 items-start gap-2 px-1.5 py-1.5">
                <Icon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-baseline gap-1.5 text-xs">
                    <span className="min-w-0 truncate font-medium text-foreground/90">{label}</span>
                    {status ? (
                      <span
                        className={cn(
                          "shrink-0 text-2xs",
                          failed ? "text-destructive" : "text-muted-foreground",
                        )}
                      >
                        {status}
                      </span>
                    ) : null}
                    {timing ? (
                      <span className="shrink-0 text-2xs text-muted-foreground">
                        <AgentElapsed
                          compact
                          agent={{
                            status: elapsedStatusOf(entry.status),
                            startedAt: timing.startedAt,
                            completedAt: timing.completedAt,
                          }}
                        />
                      </span>
                    ) : null}
                    <Tooltip>
                      <TooltipTrigger
                        delay={300}
                        render={
                          <time
                            dateTime={entry.at}
                            className="ms-auto shrink-0 text-2xs tabular-nums text-muted-foreground"
                          />
                        }
                      >
                        {time}
                      </TooltipTrigger>
                      <TooltipPopup side="left">{fullTime}</TooltipPopup>
                    </Tooltip>
                  </div>
                  {secondary ? (
                    <div className="truncate text-2xs text-muted-foreground">{secondary}</div>
                  ) : null}
                  {expandable ? (
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => toggle(entry.id)}
                      className="mt-0.5 flex w-full min-w-0 cursor-pointer items-start gap-1 rounded-sm text-start outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <ChevronRightIcon
                        aria-hidden
                        className={cn(
                          "mt-0.5 size-3 shrink-0 text-muted-foreground transition-transform",
                          open && "rotate-90",
                        )}
                      />
                      <span className="min-w-0 flex-1 space-y-1">
                        {body ? (
                          <span
                            className={cn(
                              "block text-2xs whitespace-pre-wrap break-words text-muted-foreground",
                              !open && "line-clamp-2",
                              entry.kind === "transfer" && "text-destructive",
                            )}
                          >
                            {body}
                          </span>
                        ) : null}
                        {reply ? (
                          <span
                            className={cn(
                              "block border-s-2 border-border ps-2 text-2xs whitespace-pre-wrap break-words text-foreground/80",
                              !open && "line-clamp-2",
                            )}
                          >
                            {reply}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  ) : null}
                  {link !== null && props.onOpenThread ? (
                    <button
                      type="button"
                      onClick={() => props.onOpenThread?.(link)}
                      className="mt-0.5 cursor-pointer text-2xs font-medium text-primary underline-offset-2 hover:underline"
                    >
                      <T>Open thread</T>
                    </button>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {props.total > props.entries.length ? (
        <p className="px-1.5 pt-2 text-2xs text-muted-foreground">
          <T>
            Showing the latest <Var>{props.entries.length}</Var> of <Var>{props.total}</Var> events.
          </T>
        </p>
      ) : null}
    </>
  );
}
