# Custom frontends on desktop

Try an agent’s UI changes in your everyday T3 Code window, or use a build of your own fork. Switching frontends reloads the window. Your servers and running agents keep working, and the desktop app keeps its connections and preferences. Save any unsent work first.

> **Only use code you trust.** A custom frontend runs with your desktop permissions. It can read conversations, access connected environments and run commands. That includes changes made later by agents and other contributors. Use custom frontends at your own risk. See the [limits on T3 Tools’ liability](https://t3.codes/terms-of-service#liability).

## Watch your agent’s edits live

If your agent is editing T3 Code on the same machine as your desktop app, paste this into its thread.

```text
I want to see your UI edits live in my running T3 Code desktop app.
Reuse the Vite server for the worktree you're editing, or start one
with `vp run dev:web` from that worktree's root. Don't start a backend.
Send me the exact Local URL as soon as Vite is ready, and keep Vite
running while you work.
```

**If you’re an agent following this guide**, send the URL with instructions to open **View → Use Custom Frontend…** in the desktop app, paste the URL, and choose **Trust and Use** if the user trusts the checkout. For [Tailscale or LAN](#connect-over-tailscale-or-a-lan), also send the fingerprint when it appears in the server terminal so the user can compare it before confirming.

## Choose a frontend

Open **View → Use Custom Frontend…** in the desktop app. On Windows and Linux, tap **Alt** to show the menu. Paste a development server URL or a build folder path, then choose **Trust and Use**. T3 Code remembers this choice on this device.

- **Live edits** — In a compatible T3 Code checkout, run `vp run dev:web` and paste the **Local** URL. React and CSS changes usually appear without a page reload. Changes outside a component can reload the whole window.
- **Built files** — Paste the full path to the folder containing `index.html`, such as `~/projects/t3code/apps/web/dist`, or choose **Browse…**. T3 Code watches the folder and reloads when the build changes.

Use a checkout compatible with your desktop app and servers. The URL option requires T3 Code’s Vite plugin. For other build tools, use a build folder.

## Run your own fork

Check **About T3 Code** for your installed version. If there’s a matching release tag, start your branch from that tag. The installed app supplies the desktop bridge and local server, so a newer frontend can expect features they don’t have yet. When the app updates, [bring your fork up to date](#keep-your-fork-up-to-date).

Follow the [development guide](../operations/00_development.md) to set up Vite+. Start the build from the root of your checkout.

```sh
vp i
cd apps/web
vp build --watch
```

After the first build, choose **View → Use Custom Frontend…** and browse to `apps/web/dist` or paste its absolute path. Leave the command running to rebuild on edits. For a one-off build, use `vp build` without `--watch`.

Keep these parts of the web app intact when customizing it.

- Put `index.html` at the root of the build folder and keep asset URLs relative to the origin, such as `/assets/app.js`. Desktop serves the files at its own `t3code://app` address.
- Keep desktop hash routing so reloading a thread returns you to that thread.
- Let the desktop bridge supply the backend address. Leave `VITE_HTTP_URL` and `VITE_WS_URL` unset. Check that the installed app supports any new bridge methods before calling them.

## Sigma controls in this build

### Work across projects in one chat

Open **Capsules** beside Projects in the sidebar and choose **New capsule**. Choose an environment if you have several connected. Give the task a name, add a Markdown brief, select projects on that machine and describe each project's role. You can also choose a saved team. **Create capsule** opens the first chat.

Select a capsule to filter the sidebar to its chats. Use the new chat button beside its name to start another. To bring in an existing idle chat, open its menu, choose **Move to project…**, select the capsule and confirm **Move thread**. This changes which project owns the chat. Other chats stay in their original projects.

Edit the brief, team or folders with the pencil in the list or the layers button by the composer. To put the capsule away, archive its project in T3.

Each capsule has its own T3 project and shares the selected folders with all its local-mode chats. Two capsules can use the same repositories. Local edits affect the same files in both. For independent changes, use [worktrees](multi-repo-projects.md). A worktree chat uses its own checkouts. Changes to a capsule don't move existing chats or cancel running agents.

The chat's permission mode still applies. Roles describe the task and do not enforce access restrictions. T3 keeps the folder list. Editing the Markdown file cannot add folders. The file lives at `capsules/<project-id>/CAPSULE.md` under the environment's T3 home. You can edit the brief below the header. The custom frontend checks it before sending, and includes the current brief and project roles on the first regular message and after changes. Team profiles are local to the device.

### Chat tools

- **Orchestration** sits next to the model picker. Turn it on and choose models, effort and instructions for each role. The composer model leads the team. Changing a preset affects every chat using it on this device. Enable **Default team for this project** to use it in other chats. Turning delegation off in a chat overrides both project and capsule defaults.
- Open **Task capsules** once on each device to discover a project's tasks. Each Markdown file in `.sigma/capsules` contains a brief and linked chat IDs and can appear in Git. Link chats individually or share a task with a thread group. The most recently updated open task linked directly to the chat wins, followed by a group task. Open the panel again to pick up external edits. Close or detach a task to stop using it.
- Expand **Sigma context** on a sent message to see what the lead received. The first regular message and later changes carry the setup. The lead needs access to T3 delegation tools and decides how to execute the request. Turning off delegation doesn't cancel tasks already started.
- Open **Thread details → Lineage → Agent graph and log** after a turn. Select an agent to see its task and results. Use **Load this thread's activity** for another chat. The graph shows up to 80 nodes and the log shows up to 120 events from loaded history.
- With Workflows enabled, **Workflows → Definitions → From team** creates a separate, sequential workflow. Order the agents and choose whether to pause between steps. Review and save the draft, then [start a workflow](workflows.md) with a project path or ID and a task. It keeps a copy of the selected models and instructions.

## Keep your fork up to date

Bring your fork up to date whenever T3 Code updates, or when you want upstream changes. Copy the version from **About T3 Code** and paste this into an agent thread in your fork.

```text
Update my T3 Code fork to match the desktop app I have installed,
version <paste version>, following "Keep your fork up to date" in
docs/user/custom-frontends.md. Keep my changes, and tell me about any
conflicts you resolved before I reload.
```

**If you’re an agent following this guide**, work in the fork’s checkout.

1. Add `https://github.com/pingdotgg/t3code.git` as the `upstream` remote if it’s missing, then run `git fetch upstream --tags`.
2. The release tag is `v` followed by the installed version, such as `v0.1.16-nightly.20261208.5905`. If no such tag exists, stop and tell the user. Their app may be a local or preview build.
3. Use a clean branch based on the [last compatible Sigma UI snapshot](../../README.md#build-and-connect). Merge the release tag into that branch, preserving Sigma’s features and adapting them to upstream’s APIs. Never push to `upstream`.
4. Run `vp i`, check the affected packages and test the Sigma controls. Fix any errors introduced by the merge.
5. Build in a separate checkout with `vp build` in `apps/web`. Keep the old build available until the new one works with the installed desktop bridge and server. Switching folders reloads the desktop window.
6. Report the new tag, the conflicts you resolved and anything left for the user to check.

## Use your existing T3 Connect sign-in

The desktop app keeps your sign-in when you switch frontends. If your frontend has no T3 Connect settings, it uses the public settings bundled with the desktop app. This works with both `vp run dev:web` and a build folder. You can leave `.env` alone.

If your fork configures its own deployment, supply the full set of Clerk and relay settings, and use a desktop build configured for that deployment too. The installed app only allows sign-in scripts from its own Clerk deployment. T3 Code keeps the two deployments separate. Older frontends need a rebuild from a version that supports desktop defaults.

## Connect over Tailscale or a LAN

On the other machine, run `vp run dev:web --share` for Tailscale and use the HTTPS address of the shared web server. For a trusted LAN, run `vp dev --host <LAN-IP>` from `apps/web` and use the **Network** address. Only expose a development server to people you trust. Prefer HTTPS or Tailscale. Plain HTTP leaves source code and hot reload traffic visible to the network.

Paste the server’s root URL, without a path, pairing code or query string. Compare the fingerprint shown by T3 Code with the one printed in the development server’s terminal. Cancel if they differ. A new identity at a saved address needs your approval again.

## Switch back or recover

**View → Restore Bundled Frontend** clears your saved choice. The desktop app owns this menu, so you can use it even if the custom page is blank or stuck.

If the current build disappears, the window reloads when `index.html` returns. You can also choose **Try again** after fixing a failed load. Both the load error page and the app’s crash screen offer **Use bundled frontend** to switch back.

If the development server stops, the window keeps the last page it loaded. T3 Code reloads it when the same checkout's server is back. Restarting Vite therefore doesn't drop you back to the bundled frontend. If the saved source is missing or its identity changes at startup, the app also opens with the bundled frontend. The **View** menu still shows the saved source. Once it’s available, reopen **Use Custom Frontend…** and confirm the prefilled value, or restart T3 Code.
