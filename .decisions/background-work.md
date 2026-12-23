# Background work pulses the dot

2026-12-23. How it looks is the user's choice; how it's found was found with a probe row.

A session whose agent is done, but whose background work still runs, shows its dot pulsing and its title sweeping.
Background work is a shell command started in the background or moved there after its timeout, a code-mode script,
an image or video being made, or a background subagent. A running session looks as before, with its spinner, whatever
runs in its background: the pulse is only for sessions that would otherwise look stopped.

- **The dot:** the gray dot at full `text-faint`, fading to almost gone and back (`PULSE`, `blink:1.73:0.08`, on a box
  around the dot). The user asked for "almost gone": at first it faded only to the idle dot's 0.35. An unread session's
  blue or red dot pulses instead, and its title stays bold. With reduced motion the dot holds still, darker than an
  idle one. See `pulse` and `statusMark` in `gui/sidebar.js`.
- **Elsewhere:** in the Unread group, after the running sessions and before the unread ones. In its own group it sorts
  with the running sessions. A collapsed group, Ungrouped or server row sweeps its name but keeps its count: no spinner.
  Subagents pulse the same way.
- **How it's known:** the session itself says nothing. Its record says its last run succeeded, and
  `/api/session/active` doesn't list it, just as for a stopped session. Background work is in the server's
  experimental job API, which the app uses for its activity chip: `GET /api/experimental/job?status=running` lists the
  running jobs, each with the `sessionID` that owns it, `kind` and `title`. The `experimental.job.updated` event
  carries `{ info: job }` as a job starts and ends (`completed`, `error` or `cancelled`). See `jobs`, `applyJob`,
  `loadJobs` and `background` in `gui/server.js`. As with `working`, a session also counts when a subagent under it has
  a job.
- **Long-lived work:** a dev server started in the background keeps its session pulsing until it stops.
- **Listed under its session** (2026-12-23, the user's choices): while the session is expanded, its jobs show above its
  subagents, newest first (`pushSubagents` and `jobRow` in `gui/sidebar.js`). Background subagents don't, as they
  already list as subagents. A row's icon is the app's `terminal`, `code-slash`, `photo` or `outline-video`; its text,
  the command's first line or the file's name, sweeps; its time is how long it has run. Pressing it opens its session:
  the plugin has no way to open the app's popup of a command's output. Only a shell command's row has a menu, with
  **Stop command** (`circle-xmark`), which posts `/api/experimental/job/<id>/cancel`; the job's event then takes the row
  off. The server lists only jobs still running, so a finished job's row goes.
- **Icon names:** the app's icon names aren't listed anywhere readable. `strings -a` (plain `strings` skips the
  section they're in) on the app's binary shows them packed together, each followed by its SVG paths, such as
  `code-slash<path` and `outline-video<path`. On 2026-12-23 the user saw `terminal` on a shell command's row and
  `circle-xmark` on **Stop command** draw in the app. `code-slash`, `photo` and `outline-video` come from that list and
  weren't seen drawn: an icon the app can't find draws its default icon, so check them when those rows first show.
- **From the shell:** `curl` gets 401 from the app's server. The app's own CLI signs in for you:
  `"~/Library/Application Support/rune-opencode.stable/cli/<version>/opencode-cli" api GET "/api/experimental/job?status=running"`.

## If the app changes it

The API is experimental and may change without notice. If nothing pulses any more, check the job endpoint and event in
`node_modules/@opencode/protocol/dist/groups/job.js` and `node_modules/@opencode/schema/dist/event-manifest.d.ts` after
updating `@opencode/plugin`, and the list with the CLI above. A server without it answers an error, which `loadJobs`
ignores, so sessions just don't pulse there.
