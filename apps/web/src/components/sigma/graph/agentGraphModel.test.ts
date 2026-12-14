import { deriveThreadRelationshipGraph } from "@t3tools/client-runtime/state/thread-relationships";
import { ThreadId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { buildAgentLog, deriveAgentGraph } from "./agentGraphModel";

const at = (iso: string) => DateTime.makeUnsafe(iso);

describe("agent graph", () => {
  it("names each agent by its relation to this thread and hangs threadless tasks off it", () => {
    const parent = ThreadId.make("parent");
    const current = ThreadId.make("current");
    const child = ThreadId.make("child");
    const hidden = ThreadId.make("hidden-fork");
    const task = {
      id: "task-1",
      threadId: current,
      childThreadId: null,
      title: "Search the docs",
      status: "running",
      model: "haiku",
      providerInstanceId: "claude",
      startedAt: at("2026-01-01T00:00:02Z"),
      updatedAt: at("2026-01-01T00:00:02Z"),
    };
    const childRecord = {
      ...task,
      id: "task-2",
      childThreadId: child,
      title: "Review",
      status: "completed",
    };
    const projection = {
      thread: { id: current, lineage: { parentThreadId: parent, relationshipToParent: "fork" } },
      subagents: [task, childRecord],
      contextTransfers: [],
    } as never;
    const graph = deriveThreadRelationshipGraph({
      threads: [
        {
          id: parent,
          title: "Parent",
          status: "idle",
          modelSelection: { model: "gpt-5" },
          lineage: { parentThreadId: null },
        },
        {
          id: hidden,
          title: "Hidden",
          status: "idle",
          modelSelection: { model: "gpt-5" },
          lineage: { parentThreadId: current, relationshipToParent: "fork" },
        },
      ] as never,
      projection,
    });

    const result = deriveAgentGraph({
      graph,
      currentThreadId: current,
      current: { title: "Current", status: "running", model: null, providerInstanceId: null },
      subagents: [task, childRecord] as never,
      isHidden: (threadId) => threadId === hidden,
    });

    expect(result.nodes.map((node) => [node.id, node.kind, node.title])).toEqual([
      [current, "current", "Current"],
      [parent, "parent", "Parent"],
      [child, "subagent", "Review"],
      ["task-1", "task", "Search the docs"],
    ]);
    expect(result.links.find((link) => link.target === "task-1")).toMatchObject({
      source: current,
      tree: true,
    });
    expect(result.links.some((link) => link.target === hidden)).toBe(false);

    const capped = deriveAgentGraph({
      graph,
      currentThreadId: current,
      current: { title: "Current", status: null, model: null, providerInstanceId: null },
      subagents: [task, childRecord] as never,
      maxNodes: 2,
    });
    expect(capped.nodes).toHaveLength(2);
    expect(capped.omitted).toBe(3);
  });

  it("logs each run with its own prompt and reply, newest first", () => {
    const threadId = ThreadId.make("current");
    const run = (id: string, ordinal: number, requestedAt: string) => ({
      id,
      ordinal,
      status: "completed",
      requestedAt: at(requestedAt),
      startedAt: at(requestedAt),
      completedAt: null,
      userMessageId: `user-${id}`,
      modelSelection: { model: "gpt-5" },
    });
    const { entries, total } = buildAgentLog({
      thread: { id: threadId },
      runs: [run("run-1", 1, "2026-01-01T00:00:00Z"), run("run-2", 2, "2026-01-01T00:05:00Z")],
      messages: [
        { id: "user-run-1", role: "user", runId: null, text: "First ask" },
        { id: "a1", role: "assistant", runId: "run-1", text: "First answer" },
        { id: "user-run-2", role: "user", runId: null, text: "Second ask" },
        { id: "a2", role: "assistant", runId: "run-2", text: "   " },
      ],
      subagents: [],
      runtimeRequests: [
        {
          id: "req-1",
          kind: "command",
          status: "resolved",
          decision: "accept",
          createdAt: at("2026-01-01T00:01:00Z"),
          resolvedAt: at("2026-01-01T00:01:05Z"),
        },
      ],
      checkpoints: [],
      contextTransfers: [],
    } as never);

    expect(total).toBe(3);
    expect(entries.map((entry) => entry.id)).toEqual(["run-2", "req-1", "run-1"]);
    expect(entries[0]).toMatchObject({ prompt: "Second ask", reply: null });
    expect(entries[2]).toMatchObject({ prompt: "First ask", reply: "First answer" });
  });
});
