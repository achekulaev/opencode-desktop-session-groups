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
  `settings.v3` (read-only look at the app's `opencode.sqlite`). The plugin API can't hide or resize them either:
  `Layout` only covers panels, their file sidebar and the side panel's width, and a plugin can't change the app's
  settings.

## Fitting under the app's rows

The user's choices, 2026-12-30, measured in screenshots on Desktop 2.7.0 at the app's 110% zoom.

- **A line over the section, from 2.7.0 only:** `topRule` in `gui/sidebar.js`, the same `border-weak` divider as the
  line under the list at rest, at the top of a box `TOP_RULE` tall. It has no hover, cursor or drag: the app's rows
  above keep their height. The version comes from `App.Version` (`versionAtLeast`, `ruleOnTop`), which 2.6.x has
  too. Nothing tells the plugin what's drawn above it: a slot's `view` holds only `dark`, `reducedMotion`, `Memo` and
  `Handler`, its props only the server and folder, and a node's events give positions inside the node itself.
- **Space around the search field, from 2.7.0 only:** the line sits about midway between the app's Automations text
  and the field. Under the field, `mb` on the toolbar row makes the gap down to the first row's icon as big as the
  gap up to the line. The user then had both cut by 10%: about 17 points each on screen, `TOP_RULE` 11 and `mb` 3.
- **Lined up with the app's icons, on every version:** `FRAME.pl` is 9, so a top-level row's icon starts at about
  23 points, where New session, Home, Search sessions and Automations start theirs. The Archive heading and the
  plugin-missing note follow `FRAME.pl`. The search field's border starts there too (`ml` 9 on the field, set a
  half point at a time with the user watching). Everything inside the field stays as it was.

**If the app changes it:** after a Desktop update, look at where the section draws, and check the app's own types,
`/Applications/OpenCode.app/Contents/Resources/plugin-types/opencode.d.ts`, for a new `SlotName` or a `SlotSpec`
option that places a slot above the app's rows.
