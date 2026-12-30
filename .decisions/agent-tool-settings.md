# Agent tool settings

2026-12-30. What to show is the user's choice; how the server part behaves was measured on Desktop 2.7.0.

Settings › Session groups has a switch for each agent tool, for each server (the user's choices: one list per
server, one switch per tool). The ⋮ menu's toggles stay where they are for now, as the user asked.

- **Where they're kept:** in the server part's storage, under `options`: `{ disabledTools: ["session_groups_move"] }`,
  by the names agents call the tools by. Not in the window's prefs: the tools run on the server, which can't read
  those, and a tool that's off must stay off while Desktop is closed. A tool added later starts on. The server part
  sends each tool's title and description with `options`, so an older or newer server lists its own tools.
- **RPC:** `options` reads them; `configure` takes `{ tools: { enable, disable } }`, saves, reloads its own copy's
  tools and emits `changed`. A server part from 0.13.0 or earlier answers `rpc.method_not_found`.
- **The plugin runs once for each folder:** the server's log shows `loading plugin` for it several times at once, and
  a probe that wrote `ctx.location.directory` showed three copies (home, this plugin's folder, `~/Projects`), each
  with its own memory. The app's RPC calls, which send no folder, reach the home folder's copy only.
- **Events don't reach the other copies:** `ctx.rpc(SessionGroups).events.on("changed")` in every copy fired only in
  the copy that emitted it. So every copy's `context` hook, which runs before each model request, reads the options
  again, deletes the tools that are off from `request.tools`, and reloads its tools when the options changed.
  Measured: a tool turned off through the home copy was gone from the next request in a session in this plugin's
  folder. One turned back on joined from the request after, since the reload ends after that request's tools are
  read.
- **The transform** adds only the tools that are on, and no namespace when all are off. It can't wait, so it reads
  the options from memory. OpenCode's own artifact, automation and video tools do the same: they return early from
  `tool.transform` while off and call `tool.reload()` when their config changes (`strings` on
  `Contents/Resources/opencode-cli`).
- **Each tool's `execute`** calls `allowed` first, which refuses a tool that's off, in case an agent calls it from a
  list made before it was turned off.
