import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ThreadStructure } from "@t3tools/client-runtime/state/models";
import { formatSubagentDisplayTitle } from "@t3tools/client-runtime/state/subagent-display";
import type { ThreadRelationshipGraph } from "@t3tools/client-runtime/state/thread-relationships";
import type { EnvironmentId, ServerProvider, ThreadId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { msg, T, useGT, useMessages, Var } from "gt-react";
import {
  ArrowLeftRightIcon,
  ArrowUpRightIcon,
  BotIcon,
  CornerLeftUpIcon,
  GitForkIcon,
  GlobeIcon,
  MessageSquareIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import type { MessageResolver } from "~/i18n/messages";
import { cn } from "~/lib/utils";

import { useClientSettings } from "../../../hooks/useSettings";
import { useQuietThreadProjection, useThreadStatus } from "../../../state/entities";
import { formatFullTimestamp } from "../../../timestampFormat";
import { AgentElapsed } from "../../chat/AgentElapsed";
import {
  ThreadRelationshipIcon,
  threadRelationshipStatusLabel,
} from "../../chat/ThreadRelationshipIcon";
import { Button } from "../../ui/button";
import { Dialog, DialogDescription, DialogHeader, DialogPopup, DialogTitle } from "../../ui/dialog";
import { Spinner } from "../../ui/spinner";
import { AgentGraphCanvas, type AgentGraphNodeView } from "./AgentGraphCanvas";
import { AgentLogList } from "./AgentLogList";
import {
  buildAgentLog,
  deriveAgentGraph,
  type AgentGraphNode,
  type AgentGraphNodeKind,
} from "./agentGraphModel";

const FAILED_STATUSES = new Set(["failed", "error"]);
const RUNNING_STATUSES = new Set(["running", "starting", "preparing", "waiting", "pending"]);

function kindLabel(node: AgentGraphNode, resolve: MessageResolver) {
  switch (node.kind) {
    case "current":
      return resolve(msg("This thread"));
    case "parent":
      return resolve(msg({ context: "agent graph node, the thread this one came from" })`Parent`);
    case "fork":
      return node.sideChat
        ? resolve(msg("Side chat"))
        : resolve(msg({ context: "agent graph node, a forked thread" })`Fork`);
    case "subagent":
    case "task":
      return resolve(msg({ context: "agent graph node" })`Subagent`);
    case "transfer":
      return resolve(msg("Context transfer"));
    case "remote":
      return node.subagent?.remoteChild
        ? resolve(msg`Runs on ${{ label: node.subagent.remoteChild.label }}`)
        : resolve(msg("Linked environment"));
  }
}

const KIND_ICON: Record<AgentGraphNodeKind, typeof BotIcon> = {
  current: MessageSquareIcon,
  parent: CornerLeftUpIcon,
  fork: GitForkIcon,
  subagent: BotIcon,
  task: BotIcon,
  transfer: ArrowLeftRightIcon,
  remote: GlobeIcon,
};

/**
 * The agents around a thread and what each did, read from what the client already holds. A
 * thread other than this one loads its own history only when asked to.
 */
export function AgentGraphDialog(props: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly graph: ThreadRelationshipGraph;
  readonly projection: ThreadStructure | null;
  readonly providers: ReadonlyArray<ServerProvider> | undefined;
  readonly titles: Readonly<Record<string, string>>;
  readonly isHidden: (threadId: ThreadId) => boolean;
  readonly onOpenThread: (threadId: ThreadId) => void;
}) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogPopup
        className="sm:max-w-5xl"
        closeButtonSize="icon-sm"
        initialFocus={() =>
          document.querySelector<HTMLElement>("[data-agent-node][aria-pressed='true']") ?? true
        }
      >
        {props.open ? <AgentGraphContent {...props} /> : null}
      </DialogPopup>
    </Dialog>
  );
}

function AgentGraphContent(props: Parameters<typeof AgentGraphDialog>[0]) {
  const gt = useGT();
  const m = useMessages();
  const [nowMs] = useState(() => Date.now());
  const [selectedId, setSelectedId] = useState<string>(props.threadId);
  const projection = props.projection;
  const latestRun = projection?.runs.at(-1);
  const currentTitle =
    projection?.thread.title ?? props.graph.nodes.get(props.threadId)?.thread?.title;
  const agentGraph = deriveAgentGraph({
    graph: props.graph,
    currentThreadId: props.threadId,
    current: {
      title: currentTitle ?? gt`This thread`,
      status: latestRun?.status ?? null,
      model: projection?.thread.modelSelection.model ?? null,
      providerInstanceId: projection?.thread.providerInstanceId ?? null,
    },
    subagents: projection?.subagents ?? [],
    titles: props.titles,
    isHidden: props.isHidden,
  });
  const selected =
    agentGraph.nodes.find((node) => node.id === selectedId) ??
    agentGraph.nodes.find((node) => node.kind === "current")!;
  const driverOf = (node: AgentGraphNode) =>
    props.providers?.find((provider) => provider.instanceId === node.providerInstanceId);

  const describe = (node: AgentGraphNode): AgentGraphNodeView => {
    const provider = driverOf(node);
    const driver = node.subagent?.driver ?? provider?.driver;
    const rawTitle = node.title ?? (node.missing ? gt`Unavailable thread` : gt`Untitled`);
    return {
      title:
        node.kind === "subagent" || node.kind === "task" || node.kind === "remote"
          ? formatSubagentDisplayTitle(rawTitle)
          : rawTitle,
      subtitle: [kindLabel(node, m), node.model].filter(Boolean).join(" · "),
      statusLabel: node.pendingApproval
        ? gt`Needs approval`
        : threadRelationshipStatusLabel(node.status, m),
      failed: FAILED_STATUSES.has(node.status ?? ""),
      icon: (
        <ThreadRelationshipIcon
          driver={node.kind === "current" || node.subagent ? driver : undefined}
          provider={provider}
          fallbackIcon={KIND_ICON[node.kind]}
          status={node.status}
        />
      ),
    };
  };

  const running = agentGraph.nodes.filter((node) => RUNNING_STATUSES.has(node.status ?? "")).length;
  const failed = agentGraph.nodes.filter((node) => FAILED_STATUSES.has(node.status ?? "")).length;
  const agentCount = agentGraph.nodes.length;

  return (
    <div className="flex max-h-[min(88dvh,52rem)] min-h-0 flex-col">
      <DialogHeader>
        <DialogTitle>
          <T>Agent graph</T>
        </DialogTitle>
        <DialogDescription>
          {running > 0
            ? gt`${{ agentCount }} agents · ${{ running }} running`
            : failed > 0
              ? gt`${{ agentCount }} agents · ${{ failed }} failed`
              : agentCount === 1
                ? gt`Only this thread has recorded activity so far.`
                : gt`${{ agentCount }} agents`}
          {agentGraph.omitted > 0 ? (
            <>
              {" "}
              <T>
                (<Var>{agentGraph.omitted}</Var> more not shown)
              </T>
            </>
          ) : null}
        </DialogDescription>
      </DialogHeader>
      <div className="grid min-h-0 flex-1 grid-rows-[minmax(12rem,40dvh)_minmax(0,1fr)] gap-0 border-t md:grid-cols-[minmax(0,1fr)_22rem] md:grid-rows-1">
        <div className="min-h-0 bg-muted/30 md:h-[min(62dvh,38rem)]">
          <AgentGraphCanvas
            nodes={agentGraph.nodes}
            links={agentGraph.links}
            selectedId={selected.id}
            onSelect={setSelectedId}
            describe={describe}
          />
        </div>
        <div className="min-h-0 overflow-y-auto border-t md:h-[min(62dvh,38rem)] md:border-t-0 md:border-s">
          <AgentGraphDetails
            key={selected.id}
            node={selected}
            view={describe(selected)}
            environmentId={props.environmentId}
            projection={projection}
            nowMs={nowMs}
            onOpenThread={props.onOpenThread}
          />
        </div>
      </div>
    </div>
  );
}

function DetailSection(props: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="space-y-1">
      <h4 className="text-2xs font-medium text-muted-foreground">{props.title}</h4>
      {props.children}
    </section>
  );
}

function Excerpt(props: { readonly text: string; readonly tone?: "default" | "destructive" }) {
  const [open, setOpen] = useState(false);
  const long = props.text.length > 240 || props.text.split("\n").length > 4;
  return (
    <div>
      <p
        className={cn(
          "text-xs whitespace-pre-wrap break-words",
          props.tone === "destructive" ? "text-destructive" : "text-foreground/85",
          !open && long && "line-clamp-4",
        )}
      >
        {props.text}
      </p>
      {long ? (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="cursor-pointer text-2xs font-medium text-primary underline-offset-2 hover:underline"
        >
          {open ? <T>Show less</T> : <T>Show more</T>}
        </button>
      ) : null}
    </div>
  );
}

function Timestamp(props: { readonly label: string; readonly at: string | null }) {
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  if (props.at === null) return null;
  return (
    <div className="flex justify-between gap-2 text-2xs">
      <dt className="text-muted-foreground">{props.label}</dt>
      <dd className="tabular-nums text-foreground/80">
        <time dateTime={props.at}>{formatFullTimestamp(props.at, timestampFormat)}</time>
      </dd>
    </div>
  );
}

const isoOf = (value: DateTime.Utc | null | undefined) =>
  value == null ? null : DateTime.formatIso(value);

function AgentGraphDetails(props: {
  readonly node: AgentGraphNode;
  readonly view: AgentGraphNodeView;
  readonly environmentId: EnvironmentId;
  readonly projection: ThreadStructure | null;
  readonly nowMs: number;
  readonly onOpenThread: (threadId: ThreadId) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const [loadActivity, setLoadActivity] = useState(false);
  const { node, view } = props;
  const subagent = node.subagent;
  const shell = node.kind === "current" ? null : node.shell;
  const openable = node.kind !== "current" && node.threadId !== null && !node.missing;
  const latest = shell?.latestVisibleMessage;
  const lastError = shell?.lastError;

  return (
    <div className="space-y-4 p-4">
      <header className="space-y-2">
        <div className="flex min-w-0 items-start gap-2">
          <span className="mt-0.5">{view.icon}</span>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold leading-5 wrap-anywhere">{view.title}</h3>
            <p className="text-2xs text-muted-foreground">
              {view.subtitle}
              {" · "}
              <span className={cn(view.failed && "text-destructive")}>{view.statusLabel}</span>
              {subagent ? (
                <>
                  {" · "}
                  <AgentElapsed
                    compact
                    agent={{
                      status: subagent.status,
                      startedAt: isoOf(subagent.startedAt),
                      completedAt: isoOf(subagent.completedAt),
                    }}
                  />
                </>
              ) : null}
            </p>
          </div>
        </div>
        {openable ? (
          <Button size="xs" variant="outline" onClick={() => props.onOpenThread(node.threadId!)}>
            <ArrowUpRightIcon />
            {node.kind === "subagent" ? <T>Open subagent</T> : <T>Open thread</T>}
          </Button>
        ) : null}
        {node.missing ? (
          <p className="text-2xs text-muted-foreground">
            <T>This thread isn't loaded on this device, or it was deleted.</T>
          </p>
        ) : null}
        {node.kind === "remote" ? (
          <p className="text-2xs text-muted-foreground">
            <T>Open it from the Lineage list to read it on its environment.</T>
          </p>
        ) : null}
      </header>

      {subagent ? (
        <>
          {subagent.prompt && subagent.promptOmitted !== true ? (
            <DetailSection title={gt({ context: "the instructions a subagent was given" })`Task`}>
              <Excerpt text={subagent.prompt} />
            </DetailSection>
          ) : null}
          {subagent.result && subagent.resultOmitted !== true ? (
            <DetailSection title={gt`Result`}>
              <Excerpt
                text={subagent.result}
                tone={subagent.status === "failed" ? "destructive" : "default"}
              />
            </DetailSection>
          ) : subagent.progress ? (
            <DetailSection title={gt`Progress`}>
              <Excerpt text={subagent.progress} />
            </DetailSection>
          ) : null}
          {subagent.workflow && subagent.workflow.agents.length > 0 ? (
            <DetailSection title={gt`Workflow agents`}>
              <ul className="m-0 list-none space-y-0.5 p-0">
                {subagent.workflow.agents.map((agent) => (
                  <li key={agent.index} className="flex min-w-0 items-center gap-2 text-2xs">
                    <span className="min-w-0 flex-1 truncate text-foreground/85">
                      {agent.label}
                    </span>
                    <span className="shrink-0 text-muted-foreground">
                      {threadRelationshipStatusLabel(agent.state, m)}
                    </span>
                    {agent.childThreadId ? (
                      <button
                        type="button"
                        onClick={() => props.onOpenThread(agent.childThreadId!)}
                        className="shrink-0 cursor-pointer font-medium text-primary underline-offset-2 hover:underline"
                      >
                        <T>Open</T>
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </DetailSection>
          ) : null}
          <dl className="space-y-0.5">
            <Timestamp label={gt`Started`} at={isoOf(subagent.startedAt)} />
            <Timestamp label={gt`Finished`} at={isoOf(subagent.completedAt)} />
          </dl>
        </>
      ) : null}

      {shell ? (
        <>
          {lastError ? (
            <DetailSection title={gt`Last error`}>
              <Excerpt text={lastError} tone="destructive" />
            </DetailSection>
          ) : null}
          {latest && latest.text.trim() ? (
            <DetailSection
              title={latest.role === "user" ? gt`Latest message` : gt`Latest agent output`}
            >
              <Excerpt text={latest.text.trim()} />
            </DetailSection>
          ) : null}
          {subagent ? null : (
            <dl className="space-y-0.5">
              <Timestamp label={gt`Created`} at={isoOf(shell.createdAt)} />
              <Timestamp label={gt`Last run started`} at={isoOf(shell.latestRunStartedAt)} />
              <Timestamp label={gt`Last run finished`} at={isoOf(shell.latestRunCompletedAt)} />
            </dl>
          )}
        </>
      ) : null}

      {node.kind === "current" ? (
        <DetailSection title={gt`Execution log`}>
          {props.projection ? (
            <ProjectionLog
              structure={props.projection}
              nowMs={props.nowMs}
              onOpenThread={props.onOpenThread}
            />
          ) : (
            <Loading />
          )}
        </DetailSection>
      ) : openable ? (
        <DetailSection title={gt`Execution log`}>
          {loadActivity ? (
            <LoadedThreadLog
              environmentId={props.environmentId}
              threadId={node.threadId!}
              nowMs={props.nowMs}
            />
          ) : (
            <Button size="xs" variant="outline" onClick={() => setLoadActivity(true)}>
              <T>Load this thread's activity</T>
            </Button>
          )}
        </DetailSection>
      ) : null}
    </div>
  );
}

function Loading() {
  return (
    <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
      <Spinner size="xs" />
      <T>Loading activity…</T>
    </div>
  );
}

function ProjectionLog(props: {
  readonly structure: ThreadStructure;
  readonly nowMs: number;
  readonly onOpenThread?: ((threadId: ThreadId) => void) | undefined;
}) {
  const log = buildAgentLog(props.structure);
  return (
    <AgentLogList
      entries={log.entries}
      total={log.total}
      nowMs={props.nowMs}
      onOpenThread={props.onOpenThread}
    />
  );
}

/** Subscribes to one other thread's history only while its log is on screen. */
function LoadedThreadLog(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly nowMs: number;
}) {
  const ref = scopeThreadRef(props.environmentId, props.threadId);
  const structure = useQuietThreadProjection(ref)?.projection ?? null;
  const status = useThreadStatus(ref);
  if (status === "deleted") {
    return (
      <p className="text-xs text-muted-foreground">
        <T>This thread was deleted.</T>
      </p>
    );
  }
  if (structure === null) return <Loading />;
  return <ProjectionLog structure={structure} nowMs={props.nowMs} />;
}
