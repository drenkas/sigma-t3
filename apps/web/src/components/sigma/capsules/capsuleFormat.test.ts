import { describe, expect, it } from "vite-plus/test";

import {
  type CapsuleFields,
  capsulePathFor,
  isCapsulePath,
  parseCapsule,
  selectActiveCapsule,
  serializeCapsule,
} from "./capsuleFormat";

const fields: CapsuleFields = {
  id: "c1",
  title: 'Ship "capsules": v1',
  status: "open",
  threadIds: ["thread-a"],
  group: { id: "g1", name: "Launch" },
  teamId: "team-1",
  updatedAt: "2026-12-14T10:00:00.000Z",
  brief: "## Goal\n\n---\n\nKeep it small.",
  extraHeaderLines: ["tags: [a, b]"],
};
const path = ".sigma/capsules/ship-capsules-v1-c1.md";

describe("capsule files", () => {
  it("round-trips its fields and keeps front matter it does not own", () => {
    const source = serializeCapsule(fields);
    expect(parseCapsule(path, source)).toEqual({ ...fields, path, source });
    expect(parseCapsule(path, source.replaceAll("\n", "\r\n"))?.brief).toBe(fields.brief);
  });

  it.each([
    ["plain Markdown", "# Notes\n"],
    ["no marker", '---\nid: "c1"\n---\n'],
    ["unterminated header", '---\nsigma-capsule: 1\nid: "c1"\n'],
    ["bad JSON", serializeCapsule(fields).replace('status: "open"', "status: open")],
    [
      "duplicate key",
      serializeCapsule(fields).replace("sigma-capsule: 1", 'sigma-capsule: 1\nid: "c2"'),
    ],
    ["unsafe thread id", serializeCapsule({ ...fields, threadIds: ["../x"] })],
    ["multi-line title", serializeCapsule({ ...fields, title: "a\nb" })],
  ])("treats %s as a foreign file", (_name, contents) => {
    expect(parseCapsule(path, contents)).toBeNull();
  });

  it("only reads and writes names it mints inside the capsules folder", () => {
    expect(capsulePathFor("Fix ../../etc/passwd!", "AB-12")).toBe(
      ".sigma/capsules/fix-etc-passwd-ab12.md",
    );
    expect(capsulePathFor("✨", "")).toBe(".sigma/capsules/task-0.md");
    for (const unsafe of [
      ".sigma/capsules/../secrets.md",
      ".sigma/capsules/a/b.md",
      ".sigma/capsules/.hidden.md",
      "/etc/capsules.md",
      ".sigma/capsules/Upper.md",
      ".sigma/capsules/a.txt",
    ])
      expect(isCapsulePath(unsafe), unsafe).toBe(false);
    expect(parseCapsule(".sigma/capsules/../x.md", serializeCapsule(fields))).toBeNull();
  });

  it("applies a linked open task before one shared by the group", () => {
    const capsule = (id: string, change: Partial<CapsuleFields>) => ({
      ...fields,
      id,
      path: `.sigma/capsules/${id}.md`,
      source: "",
      ...change,
    });
    const byGroup = capsule("group", { threadIds: [], updatedAt: "2026-12-14T12:00:00.000Z" });
    const linked = capsule("linked", { group: null });
    const closed = capsule("closed", { status: "closed", updatedAt: "2026-12-15T00:00:00.000Z" });
    expect(selectActiveCapsule([byGroup, linked, closed], "thread-a", "g1")?.id).toBe("linked");
    expect(selectActiveCapsule([byGroup, linked, closed], "thread-b", "g1")?.id).toBe("group");
    expect(selectActiveCapsule([byGroup, linked, closed], "thread-b", null)).toBeNull();
  });
});
