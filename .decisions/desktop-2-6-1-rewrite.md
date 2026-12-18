# Desktop 2.6.1 rewrite

2026-12-17, commit `a0c53b6`, version 0.8.0.

OpenCode Desktop 2.6.1 no longer loads Electron `.cjs` GUI bundles. Up to 0.7 the plugin was a **Sessions** tab in
the side panel, built from `src/*.tsx` with Vite. From 0.8 the window half is a script plugin in `gui/`: plain
JavaScript with JSDoc types, `gui/plugin.toml` as its manifest and `gui/init.js` as its entry. It draws a Session
groups section in the left sidebar. The server half in `src/` was kept as it was.

- **Versions:** 0.8 and later need Desktop 2.6.1 or newer. The README sends older Desktop versions to 0.7.
- **SDK:** `@opencode/plugin` is pinned to 2.6.1. Its UI API types are in
  `node_modules/@opencode/plugin/gui-experimental/opencode.d.ts`, the reference for every `ui.*` node and service.
- **Undocumented behaviour:** when the types don't say how something behaves, the app's own built-in plugins are in
  its binary as plain text: `strings -n 8 /Applications/OpenCode.app/Contents/MacOS/OpenCode | grep -n <name>` shows
  how they use an API. Otherwise measure it in the app, as in
  [Checking a change in the app](checking-changes-in-the-app.md).
- **Wording:** the user-facing name is the "Session groups section" in the sidebar. Don't call it the Sessions panel,
  in the agent tools' descriptions in `src/index.ts` too.
