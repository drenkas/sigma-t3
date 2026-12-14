# Sigma UI

Sigma UI is a custom frontend for [T3 Code Desktop](https://t3.codes/download). Use one chat to work across repositories, choose a team of agents, and follow their work in a graph and execution log.

The desktop app provides the server, provider connections, and chat history. Sigma UI runs in the desktop window. You only need to build the web client.

## Build and connect

This frontend targets **T3 Code 0.1.16**. Check **About T3 Code** before building. Install [Vite+](https://viteplus.dev/guide/) and run these commands from the repository root.

```sh
vp i
cd apps/web
vp build
```

Open **View → Use Custom Frontend…** in T3 Code, select the **`apps/web/dist`** folder containing `index.html`, and choose **Trust and Use**. Only load a build you trust. It runs with the desktop app’s permissions.

T3 remembers the folder and reloads when a new build lands. Save unsent drafts before rebuilding. To switch back, choose **View → Restore Bundled Frontend**.

## Start a task across repositories

Suppose a checkout change needs both the API and the storefront.

1. Open **Capsules → New capsule** beside Projects in the sidebar. Choose the environment that hosts both projects.
2. Name the capsule _Checkout rollout_, describe the change in Markdown, and select the two projects. Give each a role, such as _Handle duplicate requests_ and _Preserve checkout state_.
3. Choose a saved team or leave it empty. **Create capsule** opens the first chat.
4. To bring an existing idle chat into the capsule, click its title and choose **Move to project… → Checkout rollout → Move thread**. The conversation moves with the chat. The files stay where they are.
5. Select the capsule in the sidebar to filter its chats. Use the pencil to update its brief, folders, or team.

Each capsule is a separate T3 project. It stores its brief in `capsules/<project-id>/CAPSULE.md` under the environment’s T3 home. T3 controls access to the selected folders. Roles describe responsibilities, and the chat’s [permission mode](./docs/user/permission-modes.md) still applies. Two capsules can use the same local files. Choose [worktrees](./docs/user/multi-repo-projects.md) for independent changes.

## Run and inspect a team

- **Orchestration** beside the model picker lets you choose models, effort, and instructions for Workers, Review, UI, and QA. The current model leads. Presets are local to this device.
- **Sigma context** on a sent message shows the task and team instructions sent to the lead. The first regular message and later changes carry this context. Delegation requires access to T3’s delegation tools.
- **Thread details → Lineage → Agent graph and log** shows related chats, agent activity, and results. Select a node to inspect it or open its chat.

See the [Sigma controls guide](./docs/user/custom-frontends.md#sigma-controls-in-this-build) for team defaults, workflows, and single-project tasks.

## Updating

After a desktop update, match the frontend to the installed release tag. Keep the Sigma changes, check for changes to the desktop bridge and server API, and test capsule creation, an existing chat, and the graph before replacing the working build. Rebuild in the same folder. The desktop app watches the files but does not update the source checkout.

See [custom frontend setup and recovery](./docs/user/custom-frontends.md) and the [development guide](./docs/operations/00_development.md).

## Credits and license

Sigma UI is an independent project based on [T3 Code](https://github.com/pingdotgg/t3code) and ideas from [Sigma](https://github.com/drenkas/Sigma). It is unaffiliated with T3 Tools, Inc. Please report Sigma-specific issues in this repository.

The source is available under the [MIT License](./LICENSE). The license excludes upstream trademarks and branding. See [TRADEMARK.md](./TRADEMARK.md).
