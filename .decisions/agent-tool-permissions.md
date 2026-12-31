# Agent tool permissions

2026-12-30. Issue #4 asked for permission checks that `ask` and `deny` rules work with, and for a documented way to
keep every tool from agents. Measured on Desktop 2.7.0 with `opencode run` in a folder whose `opencode.json` held the
rules.

- **OpenCode checks nothing for a plugin's tool:** with an `ask` rule for `session_groups_list`, which checks no
  permission itself, the call went through without asking. So each tool that changes something calls `permit`
  (`src/index.ts`), which calls `ctx.permission.assert` with the tool's name as the action, before it changes
  anything and after the checks that change nothing ("already in that group").
- **Resources:** `create` the folder the new session runs in, on every call (it used to check only with a first
  message); `move` the group it moves to; `remove` the group it leaves; `archive` the session's ID, when restoring too.
  `save` proposes the same folder or group for **Allow always**; `archive` proposes nothing, see
  [Archiving stops a session's work](archive-stops-work.md). `list` and `current` only read and check nothing: the
  issue didn't ask for them.
- **Measured:** a `deny` for `session_groups_move` with `Probe/*` refused a move to `Probe/Denied` ("Permission
  denied: session_groups_move") and let one to `Allowed probe` through. An `ask` rule for `session_groups_remove` was
  refused by `opencode run` ("This non-interactive run cannot ask the user for permission…").
- **The prompt:** the `evaluate` hook sets `message` from `metadata.summary` for these actions. Desktop shows it on
  top, then the resource, then "Allow session_groups_move?" with **Deny** and **Allow always** (the user's
  screenshot). `opencode run` prints only `permission requested: session_groups_remove (Allowed probe)`.
- **A deny with `*` hides the tool:** with `session_groups_list` denied, the agent had no such tool; with the action
  `session_groups_*` it had none of the six, also with the rule under `agents.build.permissions`, where the `plan`
  agent still had them. So the README gives that rule to keep every tool from agents, rather than a plugin option
  such as `agentTools: false`. One would work: `ctx.options` holds the `options` of a `plugins` entry in its object
  form, `{ "package": …, "options": { … } }` (opencode.ai/docs/build/plugins/server), but the rule also works per
  agent and per project.
- **The switches can't be gated** (2026-12-30, the user asked whether turning a tool on could need a permission): an
  RPC handler's context holds only `signal` and `error` (`RpcCallContext` in `@opencode/plugin`), so `configure` can't
  tell the app from any other caller, and `ctx.permission.assert` needs a session to ask in. Agents can't reach it from
  Code Mode: `fetch("opencode:///api/rpc/…")` answers "opencode:// does not expose POST /api/rpc/…". A shell command
  can, with the password in `~/.config/opencode/service.json`, as `rpc.sh` in the session's temp folder does. So the
  README says the switches are a convenience and the rules hold, with rules that keep agents from editing the config,
  reading the password and running shell commands unasked. Another plugin's tools, such as session-bridge's
  `sessions.reply`, can approve prompts in sessions an agent opened.
