# Where the section sits in the sidebar

2026-12-30, Desktop 2.7.0.

The section is a `sidebar.section` slot (`ctx.AddSlot` in `gui/init.js`). Up to Desktop 2.6.7 it drew at the top of
the sidebar. From 2.7.0 the app draws its own rows above it: New session, Home, Search sessions and Automations. The
plugin can't put it back above them.

- **`order`** on a slot only sorts it among other plugins' slots in the same place, not against the app's own rows.
- **`sidebar.header` isn't the top of the sidebar:** a probe there, a box with a 120-point scrolling list, drew in the
  window's title bar strip, between the traffic lights and the sidebar button, about 110 points tall, over New session
  and Home, cut off at its bottom. Its rows scrolled, but nothing that tall fits there. The user's screenshot showed
  it (2026-12-30). Don't move the section there.
- The app's settings hold nothing that hides or moves those rows: `navigation`, `appearance` and `general` in
  `settings.v3` (read-only look at the app's `opencode.sqlite`).

**If the app changes it:** after a Desktop update, look at where the section draws, and check the app's own types,
`/Applications/OpenCode.app/Contents/Resources/plugin-types/opencode.d.ts`, for a new `SlotName` or a `SlotSpec`
option that places a slot above the app's rows.
