# Archiving stops a session's work

2026-12-23. The user's choices; what OpenCode does was found in its server's bundle.

The user saw archived sessions keep their shell commands running. OpenCode 2.6.7's `Session.archive` only publishes
`session.archived`: it interrupts nothing and cancels no job. `Session.remove` does both, which is why **Delete…**
needs no stop of its own ([The session menu](session-menu.md)). Found with `strings` on
`Contents/Resources/opencode-cli`, searching `Session.archive` and `Session.remove`.

- **What stops** (the user's choice): everything, as for Delete…. The session's agent, the subagents under it that
  run, and the background jobs they all own: shell commands, scripts, images, videos and background subagents.
- **Which archives** (the user's choice): every one, not only the section's own **Archive**. So the section stops it
  as `session.archived` arrives (`stopArchived` in `gui/server.js`), which covers **Cmd+Shift+S**, OpenCode's session
  list, the `session_groups_archive` tool and other clients too. It needs a window of the app open; with none, an
  archived session keeps running, as before. Each open window sends the same stops; a second stop does nothing. The
  plugin's server half can't do it: `ctx.session` has `interrupt` but no job API, and no hook runs on archive.
- **How:** it first reads the session again and stops nothing if it's no longer archived. Then
  `POST /api/session/<id>/interrupt` for the session and each running session under it, then
  `POST /api/experimental/job/<id>/cancel?quiet=true` for each job the session or a session under it owns, from
  `GET /api/experimental/job?sessionID=<id>&descendants=true&status=running` and the jobs the section knows. That's
  the order OpenCode's own `opencode.session.interrupt` tool uses (`SessionInterruptTool.Plugin` in the bundle):
  agents first, so none starts more work. `quiet=true` queues no notice of the cancelled job, which would wake the
  archived session's agent again.
- **Archive group** (the user's choice): it no longer refuses while a session inside runs or waits for an answer. Its
  confirmation names up to three sessions still running, waiting or with background work, says they stop, and its
  button says **Stop and archive** (`stopping` and `archiveGroup` in `gui/actions.js`).
- **The agent archiving its own session** is stopped mid-reply. The tool's description tells it to do that last.

## Confirmation while work goes on

2026-12-30. The user's choice: archiving or deleting a session that runs, waits for an answer or has background work
running asks first, and a request nobody can answer is refused.

- **In the section:** a session's menu says **Archive…** and **Delete…** while `goingOn` is true (`gui/actions.js`,
  the same test as the spinner, question mark and pulsing dot), and `archiveSession` and `deleteSession` confirm with
  **Stop and archive** or **Stop and delete**. A new session that already runs is no longer deleted without asking.
  **Cmd+Shift+S** and OpenCode's own session list don't go through the section, so they don't ask.
- **The tool:** `session_groups_archive` checks its permission on every call (see
  [Agent tool permissions](agent-tool-permissions.md)). When `workIn` (`src/index.ts`) finds something that archiving
  would stop, `metadata.stops` says what. The calling session and the sessions above it don't count, since they run
  because of the call. Approved, it archives; refused, the call fails with OpenCode's error and nothing changes.
- **Why a hook too:** OpenCode allows any action no rule names, so `assert` alone would never ask. The `permission`
  `evaluate` hook turns `allow` into `ask` for that action when `metadata.stops` is set, and keeps a `deny` rule.
  `save: []` leaves out **Allow always**: restoring shares the action, and work going on asks again anyway.
- **Where nobody can answer** OpenCode refuses it itself: `opencode run` rejects every permission prompt ("This
  non-interactive run cannot ask the user for permission…") unless it runs with `--auto`, which approves what no rule
  denies. Automations get "needs approval, and nobody is present to give it" (`@opencode/Permission/Unattended` in
  the bundle). Checked with `opencode run` on 2026-12-30: the agent started `sleep 600`, then the archive of its own
  session was refused. In the app, the user saw the prompt and allowing it archived the session.
- **Background jobs:** the plugin's API has no job list, so `createJobs` keeps one from `experimental.job.updated`
  events. A copy of the server part gets the events of every folder: the copy for this plugin's folder saw a job in a
  session in the home folder. A job that started before the copy loaded is missing until its next event. Whether an
  agent runs comes from `time.busy` being after `time.idle`, as `GET /api/session/active` agreed.

## If the app changes it

If OpenCode's `Session.archive` starts stopping work itself, `stopArchived` finds nothing to stop and does no harm.
Check the bundle as above, and remove it if you like.
