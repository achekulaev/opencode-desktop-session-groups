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

## If the app changes it

If OpenCode's `Session.archive` starts stopping work itself, `stopArchived` finds nothing to stop and does no harm.
Check the bundle as above, and remove it if you like.
