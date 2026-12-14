export const CAPSULE_DIRECTORY = ".sigma/capsules";
export const CAPSULE_TITLE_MAX_LENGTH = 120;
export const CAPSULE_BRIEF_MAX_LENGTH = 20_000;

const MARKER_LINE = "sigma-capsule: 1";
// Only names this module mints are read or written, so no path can climb out or hit a link target.
const CAPSULE_PATH_PATTERN = /^\.sigma\/capsules\/[a-z0-9][a-z0-9-]{0,63}\.md$/;
const ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
const THREAD_ID_PATTERN = /^[a-zA-Z0-9_.:-]{1,128}$/;
const SINGLE_LINE_PATTERN = /^[^\p{Cc}]+$/u;
const KNOWN_KEYS = new Set(["id", "title", "status", "threads", "group", "team", "updatedAt"]);

export type CapsuleStatus = "open" | "closed";

export interface CapsuleFields {
  readonly id: string;
  readonly title: string;
  readonly status: CapsuleStatus;
  readonly threadIds: readonly string[];
  readonly group: { readonly id: string; readonly name: string } | null;
  readonly teamId: string | null;
  readonly updatedAt: string;
  readonly brief: string;
  /** Front matter lines this format does not own, written back unchanged. */
  readonly extraHeaderLines: readonly string[];
}

export interface Capsule extends CapsuleFields {
  readonly path: string;
  /** The exact file text last read or written. A save refuses once the file no longer matches. */
  readonly source: string;
}

export function isCapsulePath(path: string): boolean {
  return CAPSULE_PATH_PATTERN.test(path);
}

export function isCapsuleId(id: string): boolean {
  return ID_PATTERN.test(id);
}

export function capsulePathFor(title: string, suffix: string): string {
  const slug = title
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  const safeSuffix = suffix
    .toLowerCase()
    .replaceAll(/[^a-z0-9]/g, "")
    .slice(0, 8);
  return `${CAPSULE_DIRECTORY}/${slug || "task"}-${safeSuffix || "0"}.md`;
}

function isSingleLine(value: unknown, maxLength: number): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= maxLength &&
    SINGLE_LINE_PATTERN.test(value)
  );
}

export function serializeCapsule(fields: CapsuleFields): string {
  const header = [
    "---",
    MARKER_LINE,
    `id: ${JSON.stringify(fields.id)}`,
    `title: ${JSON.stringify(fields.title)}`,
    `status: ${JSON.stringify(fields.status)}`,
    `threads: ${JSON.stringify(fields.threadIds)}`,
    ...(fields.group
      ? [`group: ${JSON.stringify({ id: fields.group.id, name: fields.group.name })}`]
      : []),
    ...(fields.teamId ? [`team: ${JSON.stringify(fields.teamId)}`] : []),
    `updatedAt: ${JSON.stringify(fields.updatedAt)}`,
    ...fields.extraHeaderLines,
    "---",
  ];
  return `${header.join("\n")}\n\n${fields.brief.trim()}\n`;
}

/** Null for anything that is not a well-formed capsule; such files are never overwritten. */
export function parseCapsule(path: string, contents: string): Capsule | null {
  if (!isCapsulePath(path)) return null;
  const text = contents.replaceAll("\r\n", "\n");
  if (!text.startsWith("---\n")) return null;
  const headerEnd = text.indexOf("\n---", 3);
  if (headerEnd < 0) return null;
  const afterHeader = text.slice(headerEnd + 4);
  if (afterHeader !== "" && !afterHeader.startsWith("\n")) return null;
  const headerLines = text.slice(4, headerEnd).split("\n");
  if (headerLines[0] !== MARKER_LINE) return null;

  const values = new Map<string, unknown>();
  const extraHeaderLines: string[] = [];
  for (const line of headerLines.slice(1)) {
    const match = /^([A-Za-z]+): (.*)$/.exec(line);
    if (!match || !KNOWN_KEYS.has(match[1]!)) {
      if (line.trim() === "---") return null;
      extraHeaderLines.push(line);
      continue;
    }
    if (values.has(match[1]!)) return null;
    try {
      values.set(match[1]!, JSON.parse(match[2]!));
    } catch {
      return null;
    }
  }

  const id = values.get("id");
  const title = values.get("title");
  const status = values.get("status");
  const threads = values.get("threads");
  const group = values.get("group");
  const team = values.get("team");
  const updatedAt = values.get("updatedAt");
  if (typeof id !== "string" || !isCapsuleId(id)) return null;
  if (!isSingleLine(title, CAPSULE_TITLE_MAX_LENGTH)) return null;
  if (status !== "open" && status !== "closed") return null;
  if (
    !Array.isArray(threads) ||
    threads.length > 500 ||
    !threads.every((thread) => typeof thread === "string" && THREAD_ID_PATTERN.test(thread))
  )
    return null;
  let parsedGroup: CapsuleFields["group"] = null;
  if (group !== undefined) {
    if (typeof group !== "object" || group === null) return null;
    const groupId = (group as { id?: unknown }).id;
    const groupName = (group as { name?: unknown }).name;
    if (typeof groupId !== "string" || !isCapsuleId(groupId) || !isSingleLine(groupName, 80))
      return null;
    parsedGroup = { id: groupId, name: groupName };
  }
  if (team !== undefined && !isSingleLine(team, 128)) return null;
  if (!isSingleLine(updatedAt, 64)) return null;
  const brief = afterHeader.replace(/^\n+/, "").trimEnd();
  if (brief.length > CAPSULE_BRIEF_MAX_LENGTH) return null;

  return {
    id,
    title,
    status,
    threadIds: [...new Set(threads as string[])],
    group: parsedGroup,
    teamId: typeof team === "string" ? team : null,
    updatedAt,
    brief,
    extraHeaderLines,
    path,
    source: contents,
  };
}

/** The capsule that applies to a thread: one linked to it first, else one shared by its group. */
export function selectActiveCapsule(
  capsules: readonly Capsule[],
  threadId: string,
  groupId: string | null,
): Capsule | null {
  const open = capsules.filter((capsule) => capsule.status === "open");
  const newestFirst = (a: Capsule, b: Capsule) => b.updatedAt.localeCompare(a.updatedAt);
  return (
    open.filter((capsule) => capsule.threadIds.includes(threadId)).toSorted(newestFirst)[0] ??
    (groupId === null
      ? null
      : (open.filter((capsule) => capsule.group?.id === groupId).toSorted(newestFirst)[0] ?? null))
  );
}

/** Agent-facing text; stays English. */
export function formatCapsuleBrief(capsule: Capsule): string {
  return [
    `Task capsule "${capsule.title}" (${capsule.path}, shared with other chats on this task):`,
    capsule.brief || "(no brief written yet)",
  ].join("\n");
}
