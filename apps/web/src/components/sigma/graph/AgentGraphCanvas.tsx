import { useGT } from "gt-react";
import { MaximizeIcon, MinusIcon, PlusIcon } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { observeResize } from "~/lib/observeResize";
import { cn } from "~/lib/utils";
import { Button } from "../../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { layoutAgentGraph, NODE_H, NODE_W } from "./agentGraphLayout";
import type { AgentGraphLink, AgentGraphNode, AgentGraphNodeKind } from "./agentGraphModel";

const KIND_ACCENT: Record<AgentGraphNodeKind, string> = {
  current: "bg-primary",
  parent: "bg-muted-foreground/60",
  fork: "bg-info",
  subagent: "bg-violet-500",
  task: "bg-violet-500/60",
  transfer: "bg-cyan-500",
  remote: "bg-amber-500",
};

const clampZoom = (value: number) => Math.max(0.35, Math.min(1.75, value));
// Leaves room under the graph for the zoom toolbar.
const TOOLBAR_CLEARANCE = 44;
const fitView = (viewport: HTMLDivElement, width: number, height: number) => {
  const zoom = Math.max(
    0.35,
    Math.min(
      1,
      (viewport.clientWidth - 16) / width,
      (viewport.clientHeight - 8 - TOOLBAR_CLEARANCE) / height,
    ),
  );
  return { zoom, x: Math.max(8, (viewport.clientWidth - width * zoom) / 2), y: 8 };
};

export interface AgentGraphNodeView {
  readonly title: string;
  readonly subtitle: string;
  readonly statusLabel: string;
  readonly icon: ReactNode;
  readonly failed: boolean;
}

/**
 * Agents as an indented tree on a pannable, zoomable canvas. It lays out once per data change and
 * never animates on its own; panning and zooming only move one transformed layer.
 */
export function AgentGraphCanvas(props: {
  readonly nodes: ReadonlyArray<AgentGraphNode>;
  readonly links: ReadonlyArray<AgentGraphLink>;
  readonly selectedId: string;
  readonly onSelect: (id: string) => void;
  readonly describe: (node: AgentGraphNode) => AgentGraphNodeView;
}) {
  const gt = useGT();
  const layout = layoutAgentGraph(
    props.nodes.map((node) => node.id),
    props.links,
  );
  const byId = new Map(props.nodes.map((node) => [node.id, node]));
  const viewportRef = useRef<HTMLDivElement>(null);
  const movedRef = useRef(false);
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const [view, setView] = useState({ zoom: 1, x: 8, y: 8 });
  const [hover, setHover] = useState<string | null>(null);
  const { width, height } = layout;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fits the canvas to the viewport's size until the user pans or zooms
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    return observeResize(viewport, () => {
      if (!movedRef.current && viewport.clientWidth > 0) {
        setView(fitView(viewport, width, height));
      }
    });
  }, [viewportRef, width, height]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- React wheel listeners are passive; zoom must stop the page scrolling
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      movedRef.current = true;
      setView((old) => ({ ...old, zoom: clampZoom(old.zoom * (event.deltaY > 0 ? 0.9 : 1.1)) }));
    };
    viewport.addEventListener("wheel", onWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", onWheel);
  }, [viewportRef]);

  const zoomBy = (factor: number) => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    movedRef.current = true;
    const cx = viewport.clientWidth / 2;
    const cy = viewport.clientHeight / 2;
    setView((old) => {
      const zoom = clampZoom(old.zoom * factor);
      return {
        zoom,
        x: cx - ((cx - old.x) * zoom) / old.zoom,
        y: cy - ((cy - old.y) * zoom) / old.zoom,
      };
    });
  };
  const fit = () => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    movedRef.current = false;
    setView(fitView(viewport, width, height));
  };

  const panKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    const step = (
      {
        ArrowLeft: [40, 0],
        ArrowRight: [-40, 0],
        ArrowUp: [0, 40],
        ArrowDown: [0, -40],
      } as Record<string, [number, number]>
    )[event.key];
    if (!step) return;
    event.preventDefault();
    movedRef.current = true;
    setView((old) => ({ ...old, x: old.x + step[0], y: old.y + step[1] }));
  };
  const nodeKeys = (event: KeyboardEvent<HTMLButtonElement>, id: string) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    event.stopPropagation();
    const index = layout.order.findIndex((item) => item.id === id);
    const next = layout.order[index + (event.key === "ArrowDown" ? 1 : -1)];
    if (!next) return;
    props.onSelect(next.id);
    viewportRef.current
      ?.querySelector<HTMLButtonElement>(`[data-agent-node="${CSS.escape(next.id)}"]`)
      ?.focus();
  };

  const focusId = hover ?? props.selectedId;
  const related = (link: AgentGraphLink) => link.source === focusId || link.target === focusId;

  return (
    <div className="relative size-full min-h-0">
      <div
        ref={viewportRef}
        role="region"
        aria-label={gt`Agent graph canvas. Arrow keys pan; on a node they move between agents.`}
        tabIndex={0}
        className="relative size-full cursor-grab touch-none overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:cursor-grabbing"
        onKeyDown={panKeys}
        onPointerDown={(event) => {
          if ((event.target as Element).closest("button")) return;
          dragRef.current = { x: event.clientX, y: event.clientY, ox: view.x, oy: view.y };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          if (!drag) return;
          movedRef.current = true;
          setView((old) => ({
            ...old,
            x: drag.ox + event.clientX - drag.x,
            y: drag.oy + event.clientY - drag.y,
          }));
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
      >
        <div
          className="absolute top-0 left-0 origin-top-left"
          style={{
            width,
            height,
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
          }}
        >
          <svg
            width={width}
            height={height}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 text-muted-foreground"
          >
            {layout.paths.map(({ link, tree, d }) => (
              <path
                key={link.id}
                d={d}
                fill="none"
                stroke="currentColor"
                strokeOpacity={related(link) ? 0.9 : tree ? 0.4 : 0.55}
                strokeWidth={related(link) ? 1.75 : 1.25}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={tree ? undefined : "3 4"}
              />
            ))}
          </svg>
          {layout.order.map(({ id }) => {
            const node = byId.get(id)!;
            const point = layout.positions.get(id)!;
            const card = props.describe(node);
            const selected = props.selectedId === id;
            return (
              <button
                key={id}
                type="button"
                data-agent-node={id}
                aria-pressed={selected}
                aria-label={`${card.title}. ${card.subtitle}. ${card.statusLabel}.`}
                className={cn(
                  "absolute flex cursor-pointer flex-col justify-center gap-0.5 overflow-hidden rounded-lg border bg-card py-1.5 ps-3.5 pe-2.5 text-start shadow-xs/5 outline-none transition-[border-color,box-shadow] hover:border-foreground/25 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  selected ? "border-primary ring-1 ring-inset ring-primary" : "border-border",
                  !selected && node.pendingApproval && "border-warning",
                  !selected && card.failed && "border-destructive/60",
                )}
                style={{ left: point.x, top: point.y, width: NODE_W, height: NODE_H }}
                onClick={() => props.onSelect(id)}
                onKeyDown={(event) => nodeKeys(event, id)}
                onPointerEnter={() => setHover(id)}
                onPointerLeave={() => setHover(null)}
              >
                <span
                  aria-hidden="true"
                  className={cn("absolute inset-y-0 start-0 w-[3px]", KIND_ACCENT[node.kind])}
                />
                <span className="flex w-full min-w-0 items-center gap-2">
                  {card.icon}
                  <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">
                    {card.title}
                  </span>
                </span>
                <span className="flex w-full min-w-0 items-center gap-1 text-2xs text-muted-foreground">
                  <span className="min-w-0 truncate">{card.subtitle}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={cn(
                      "shrink-0",
                      card.failed && "text-destructive",
                      node.pendingApproval && "text-warning",
                    )}
                  >
                    {card.statusLabel}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div
        role="toolbar"
        aria-label={gt`Graph view`}
        className="absolute end-2 bottom-2 flex items-center gap-0.5 rounded-lg border bg-popover/95 p-0.5 shadow-xs/5"
      >
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={gt`Zoom out`}
          onClick={() => zoomBy(0.8)}
        >
          <MinusIcon />
        </Button>
        <output
          aria-label={gt`Graph zoom`}
          className="w-9 text-center text-2xs tabular-nums text-muted-foreground"
        >
          {Math.round(view.zoom * 100)}%
        </output>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={gt`Zoom in`}
          onClick={() => zoomBy(1.25)}
        >
          <PlusIcon />
        </Button>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button size="icon-xs" variant="ghost" aria-label={gt`Fit to view`} onClick={fit} />
            }
          >
            <MaximizeIcon />
          </TooltipTrigger>
          <TooltipPopup side="top">{gt`Fit to view`}</TooltipPopup>
        </Tooltip>
      </div>
    </div>
  );
}
