# Updates from the section

2026-12-23. What it shows is the user's choice; how it's found out was read from the server's API and tested on it.

When a newer version of the plugin is out for the app's own server, a dot sits on the toolbar's ⋮ button and
**Update Session groups** heads its menu, with the new version as its detail. Another server's update is in that
server's ⋯ menu, with a line in its row's tooltip, but no dot. The code is in `gui/updates.js`, with `pluginUpdate`,
`updatePlugin`, `seeUpdate` and `settleUpdate` in `gui/actions.js`, and `moreButton` and `updateItem` in
`gui/sidebar.js`.

- **The dot** (the user's choice): the unread dot (`DOT`, `accent`), pinned to the button's top right corner. Opening
  the ⋮ menu takes it away until a newer version is out: `seenUpdate` in the prefs keeps the version it showed
  (`updateKey`). On 2026-12-23 the user saw it draw, and a click on the dot itself opens the menu.
- **The item updates in place** (the user's choice): it posts `/api/plugin/update` with the target as the server's
  config names it, as `opencode plugin update` does, then reads back what's installed. While it runs the item says
  **Updating Session groups…** and is grayed out. The app drew the `arrow-down-to-line` icon on 2026-12-23.
- **How it's known:** `GET /api/plugin` lists the plugin with its `source`: `local` for a folder, as the user's own copy
  is, which gets no item, or `package` with its `target` and `version`. `POST /api/plugin/check` with that target asks
  npm, and marks it `outdated`; it doesn't say which version. Exact versions are pinned and never show as outdated.
  The section checks when a server connects, every 6 hours, and on `plugin.updated`.
- **The version shown** comes from the plugin's server part: RPC `latest` reads npm's `dist-tags` and keeps the answer
  for an hour (`createLatest` in `src/index.ts`). The window half could only reach npm with the `network` capability,
  which the user would have to grant. It shows only for a bare name or `@latest`, which update to npm's latest. A
  server part from 0.10.1 or earlier answers `rpc.method_not_found` at once, and the item then shows no version.
- **The toast when it's done:** a toast closes when the plugin goes away, and updating the app's own server reloads the
  plugin, so the copy that started the update may be gone before it ends. Before updating it saves `pendingUpdate`
  (the version it updates from); whichever copy then sees a different version installed says **Updated Session groups
  to …** and clears it (`settleUpdate`, run from `init.js` on each change). One older than 30 minutes, or with the
  same version still installed, is dropped without a word. Another server's update says so in the same copy.
- **What's new** opens the GitHub releases page, which lists the release notes every published version gets (see
  AGENTS.md). After a bare-name install the toast says to add it again with `@latest`, with a link to the README's
  Updates section.

## Not checked in the app yet

The user's own copy is a local folder, so only the demo scene `updates` has shown the item. A real update hasn't run:
whether the app reloads the window half on its own after `/api/plugin/update`, or asks the user to enable the plugin
again first, isn't known. To try it without reaching users on `@latest`, publish under the `next` tag, install
`opencode-desktop-session-groups@next` in place of the local copy, then publish another `next`.
