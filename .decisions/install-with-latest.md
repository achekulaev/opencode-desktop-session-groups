# Install with @latest

2026-12-23, after version 0.10.1.

The user wants installs to update themselves, so every install command and config example says
`opencode-desktop-session-groups@latest`: in `README.md` and in `MISSING_MESSAGE` in `gui/server.js`.

- **A bare name doesn't update:** OpenCode keeps `opencode-desktop-session-groups` on the version it first installed;
  only `opencode plugin update` moves it. With `@latest`, OpenCode checks when it starts and every 24 hours, installs a
  newer version and reloads the plugin ([docs](https://opencode.ai/docs/plugins#manage)).
- **Not a caret range:** the plugin is on 0.x, so `@^0.10.0` would only take 0.10.x versions and never 0.11.0.
- **`plugin add` keeps the tag:** `opencode plugin add opencode-desktop-session-groups@latest` writes
  `"opencode-desktop-session-groups@latest"` to the config. `plugin update` and `plugin remove` take the name exactly as
  configured: the bare name fails with "is not configured" on a `@latest` entry (tested 2026-12-23 with OpenCode's
  `XDG_*` folders pointed at a temporary folder; that starts a service there, so `opencode service stop` it after).
- **Every publish reaches users within a day:** a version that needs a newer OpenCode Desktop also installs on older
  apps. Say so in the README when the minimum Desktop version goes up. If a new version fails to load, OpenCode keeps
  the previous one running.
