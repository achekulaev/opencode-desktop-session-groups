# Unload a test folder before deleting it

2026-12-30, after testing permission rules with `opencode run` in temporary folders.

- **What loads:** `opencode run` in a folder runs on the desktop's OpenCode server. The server loads the folder
  ("location services booted" in its log) and starts every MCP server in the config there. On this machine that's 13
  MySQL servers and the probe servers, about 40 processes with their `npm exec` wrappers. They keep running after
  `opencode run` exits, and the server doesn't unload the folder on its own.
- **What goes wrong:** deleting the folder while they run makes the MySQL servers spin. Each writes its log in a
  folder under its working folder, and once that's gone a log write loops at about 88% of a core. On 2026-12-30 the
  `perm-test`, `all-off-test` and `archived-test` folders left 24 of them spinning, and the user had another agent
  `kill -9` them.
- **Before deleting a test folder,** unload it: `DELETE /api/debug/location?location[directory]=<folder>` answers 204
  and stops its MCP servers, as the server's hourly reload of the home folder shows: after it, only the new copy's
  servers run. `GET /api/debug/location` lists the folders loaded. Then check that no `server-final.js` process is
  left in a folder that's gone, with `lsof -a -p <pid> -d cwd`.
- **Use one test folder** for all of a session's `opencode run` checks, rather than a new one for each.
