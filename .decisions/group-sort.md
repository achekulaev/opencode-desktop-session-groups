# Sort groups by

2026-12-28, Desktop 2.6.7. The user's choices.

The user wants the groups they use most at the top of the list. [PR #3](https://github.com/achekulaev/opencode-desktop-session-groups/pull/3)
(guapisolo) let you drag groups into your own order; the user first chose a sort setting over that. Don't merge or
close PR #3 yourself. On 2026-12-28, after 0.12.0, the user had a comment posted there: it points to Pin group and
Sort groups by, says why there's no manual order (it leaves unclear how groups never dragged sort next to dragged
ones, where new groups go, and what the order means under Recent activity), and asks its author to close it if that
covers what they need. guapisolo asked for a manual order under Sort groups by instead, and on 2026-12-29 the user
chose two that answer those questions: see [Manual group order](manual-group-order.md).

- **Where:** **Sort groups by** in the toolbar's ⋮ menu only, not in a group's ⋯ menu, in its own section after the
  Unread group's items and before Sync animations and Refresh (`sortItem` and `moreMenu` in `gui/sidebar.js`). It was
  first on top of the menu; the user moved it. Its submenu: **Name (A–Z)**, **Name (Z–A)**, **Recent activity**,
  **Oldest activity**, with an en dash, then a line and **Manual (new on top)** and **Manual (new at bottom)**, with
  the app's tick (`checked`) by the one picked (`SORT_TITLES`). A `separator` in a submenu draws, in Desktop 2.6.7.
- **One setting:** the `groupSort` pref in `gui/prefs.js`, one of `GROUP_SORTS` in `gui/groups.js`, for every list of
  groups (the top level and the subgroups in each group) on every server. `name-az` by default, the order groups were
  always in, and prefs saved before it load as that. `groupSort` and `setGroupSort` in `gui/actions.js`.
- **No current sort beside the title:** the user wanted it there, in grey, as `detail`, but Desktop 2.6.7 draws no
  `detail` on an item with a submenu: see [Menu icons](menu-icons.md).
- **Its icon:** the app's `chevron-grabber-vertical` (⌃⌄, `SORT_ICON`), which a probe item showed drawn on a plain
  item. Desktop 2.6.7 draws no icon on an item with a submenu, so it doesn't show yet.
- **By name:** `compareNames`, numbers in order and case ignored; Z–A is the reverse.
- **By activity:** a group's time is the newest `updated` of any session in it, its subgroups included (`latest` in
  `buildTree`). Only the sessions the view shows count, as `serverView` passes only those: in the active list the ones
  not archived, in the Archive view the archived ones, while searching the matches.
  - **Something going on comes first** (the user asked, 2026-12-28, on seeing a group with a running session listed
    below one whose finished session was newer): a group where a session runs, waits for an answer or has background
    work running, itself or in a subgroup (`active` in `buildTree`, passed by `serverView`), counts as the most recent.
    Recent activity lists those groups first, Oldest activity last, each among themselves by their time.
  - Groups with no session in the view come after all the others, in name order, in both.
  - Groups with the same time are in name order.
- **Groups only:** sessions in a group keep their order (`rank` in `serverView`, then newest first). The Unread group
  stays on top and Ungrouped at the bottom.
- **Pinned groups first:** in each list, the pinned groups come before the others, each part in the order picked. See
  [Pinned groups](pinned-groups.md).
- **Live:** the list is built again whenever a session's activity or status changes, so groups move at once. Nothing
  holds the order while the pointer is over the list. To keep groups still, pick a manual order.
- **Nothing on the server:** no paths, group membership or server data change, and the sort works without the plugin's
  server part. The `session_groups_list` agent tool's own `buildTree` in `src/groups.ts` keeps name order.
- **Demo:** a scene's `groupSort` field, applied to prefs in `gui/demo.js` and checked by `sceneProblems`. The `sort`
  scene lists groups by Recent activity, with an empty group and a session running in Research that only it has.
