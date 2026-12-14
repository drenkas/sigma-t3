# Sigma UI

Sigma UI is a custom frontend for [T3 Code Desktop](https://t3.codes/download). Use one chat to work across repositories, choose a team of agents, and follow their work in a graph and execution log.

The desktop app provides the server, provider connections, and chat history. Sigma UI runs in the desktop window. You only need to build the web client.

## Build and connect

Check **About T3 Code** and install [Vite+](https://viteplus.dev/guide/). For **T3 Code 0.1.16**, use the matching Sigma UI snapshot. From the repository root, create a separate checkout once.

```sh
git worktree add --detach ../sigma-ui-0.1.16 46c0b5499ea18a9f5d010dc7b26c7e1a9b74d823
cd ../sigma-ui-0.1.16
```

If you already have that checkout, open its root directory. To build the development version instead, start at the root of `main`. It includes newer T3 changes and may require a newer server or desktop bridge.

```sh
vp i
cd apps/web
vp build
```

Open **View → Use Custom Frontend…** in T3 Code, select the **`apps/web/dist`** folder containing `index.html`, and choose **Trust and Use**. Only load a build you trust. It runs with the desktop app’s permissions.

T3 remembers the folder and reloads when a new build lands. Save unsent drafts before rebuilding. To switch back, choose **View → Restore Bundled Frontend**.

## Start a task across repositories

Suppose a checkout change needs both the API and the storefront.

1. Open **Capsules** beside Projects in the sidebar. Choose the environment that hosts both projects, then **New capsule**.
2. Name the capsule _Checkout rollout_, describe the change in Markdown, and select the two projects. Give each a role, such as _Handle duplicate requests_ and _Preserve checkout state_.
3. Choose a saved team or leave it empty. **Create capsule** opens the first chat.
4. To bring an existing idle chat into the capsule, open its menu and choose **Move to project… → Checkout rollout → Move thread**. The conversation moves with the chat. The files stay where they are.
5. Select the capsule in the sidebar to filter its chats. Use the pencil to update its brief, folders, or team.

Each capsule is a separate T3 project. It stores its brief in `capsules/<project-id>/CAPSULE.md` under the environment’s T3 home. T3 controls access to the selected folders. Roles describe responsibilities, and the chat’s [permission mode](./docs/user/permission-modes.md) still applies. Two capsules can use the same local files. Choose [worktrees](./docs/user/multi-repo-projects.md) for independent changes.

## Run and inspect a team

- **Orchestration** beside the model picker lets you choose models, effort, and instructions for Workers, Review, UI, and QA. The current model leads. Presets are local to this device.
- **Sigma context** on a sent message shows the task and team instructions sent to the lead. The first regular message and later changes carry this context. Delegation requires access to T3’s delegation tools.
- **Thread details → Lineage → Agent graph and log** shows related chats, agent activity, and results. Select a node to inspect it or open its chat.

See the [Sigma controls guide](./docs/user/custom-frontends.md#sigma-controls-in-this-build) for team defaults, workflows, and single-project tasks.

## Updating

The desktop app watches built files. Updating T3 Code leaves your Sigma UI checkout and build unchanged.

1. Check **About T3 Code** for the installed version. Keep the working build until its replacement is ready.
2. Start from the previous compatible Sigma UI snapshot on a branch and merge the matching [T3 Code release tag](https://github.com/pingdotgg/t3code/tags). Bring across any newer Sigma UI fixes and check the desktop bridge and server API.
3. Build in a separate folder and use **View → Use Custom Frontend…** to try it. Create a capsule, open an existing chat, send a message with a team, and check the graph. To roll back, select the previous folder.

## Repository

Sigma UI is the primary product on `main`. The [web client](./apps/web) contains the [Sigma controls](./apps/web/src/components/sigma). This repository also retains the standalone Sigma T3 app and its [packaging](./docs/operations/sigma-fork.md) and [upstream sync](./docs/operations/sigma-upstream-sync.md) procedures. Those are separate from installing a custom frontend.

See [custom frontend setup and recovery](./docs/user/custom-frontends.md) and the [development guide](./docs/operations/00_development.md).

## Credits and license

Sigma UI is an independent project based on [T3 Code](https://github.com/pingdotgg/t3code) and ideas from [Sigma](https://github.com/drenkas/Sigma). It is unaffiliated with T3 Tools, Inc. Please report Sigma-specific issues in this repository.

The source is available under the [MIT License](./LICENSE). The license excludes upstream trademarks and branding. See [TRADEMARK.md](./TRADEMARK.md).
