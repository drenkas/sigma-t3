import { ProjectId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import {
  isWorkspaceCapsule,
  workspaceRootFor,
  workspaceInput,
  serializeWorkspace,
  workspaceBrief,
} from "./workspaceModel";

const id = ProjectId.make("31e1f651-b3dd-40c3-8db5-cc550b27a564");
const folder = { name: "API", path: "/repo/api", role: "Validate the contract" };
const input = {
  title: "Checkout",
  brief: "## Task\nAdd payment",
  teamId: "payments",
  folders: [folder],
};

it("keeps each capsule outside both the source project and scratch cleanup", () => {
  expect(workspaceRootFor("/srv/host/scratch", id)).toBe(`/srv/host/capsules/${id}`);
  expect(isWorkspaceCapsule(workspaceRootFor("D:\\Host\\projects", id), id)).toBe(true);
  expect(isWorkspaceCapsule("/repo/capsules/checkout", id)).toBe(false);
  expect(isWorkspaceCapsule(`/repo/capsules/${id}/docs`, id)).toBe(false);
  expect(isWorkspaceCapsule(`/repo/capsules/${id}`, ProjectId.make("other"))).toBe(false);
  expect(() => workspaceRootFor("/repo/other", id)).toThrow();
});

it("keeps the brief and roles, while only T3 determines which folders a chat has", () => {
  const file = serializeWorkspace(input);
  expect(workspaceInput(file.replaceAll("\n", "\r\n"), input)).toEqual(input);
  const edited = workspaceInput(file, {
    title: "New title",
    folders: [{ name: "UI", path: "/repo/ui" }],
  });
  expect(edited.folders).toEqual([{ name: "UI", path: "/repo/ui", role: "" }]);
  expect(workspaceBrief(edited, false)).toContain("New title");
  expect(workspaceBrief(edited, false)).not.toContain("/repo/api");
  expect(workspaceBrief(input, false)).toContain("Validate the contract");
  expect(workspaceBrief(input, false)).toContain("/repo/api");
  expect(workspaceBrief(input, true)).not.toContain("/repo/api");
  expect(() => workspaceInput("broken", input)).toThrow();
});
