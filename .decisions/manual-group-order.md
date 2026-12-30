# Manual group order

2026-12-29, Desktop 2.6.7. The user's choices, after guapisolo asked for it on
[PR #3](https://github.com/achekulaev/opencode-desktop-session-groups/pull/3).

**Sort groups by** has two manual orders, after a line under Oldest activity: **Manual (new on top)** and **Manual
(new at bottom)** (`manual-top`, `manual-bottom` in `GROUP_SORTS`). In them, a group is dragged into its place by a
handle. The user first ruled a manual order out (see [Sort groups by](group-sort.md)), then chose this one, as it
says where groups never dragged and new groups go.

- **Saved like pins:** `arranged` in the prefs for the app's own server, `servers[key].arranged` for the others
  (`gui/prefs.js`): group paths, of which only siblings' places among each other count. Nothing on the server changes,
  and the `session_groups_list` agent tool keeps name order, as the server part can't see the app's prefs.
- **The first pick takes the screen:** picking a manual order from another sort saves each server's groups as the list
  shows them then, pins included (`takeOrder` in `gui/actions.js`, called by `setGroupSort`). Only while a server's
  `arranged` is empty: picking it again later brings back the order made by hand (the user chose this over taking the
  screen each time). Switching between the two manual orders only changes where new groups go. A server not loaded
  then starts once it is, its groups in name order.
- **New groups:** a group with no place yet shows at the top of its list, under the pinned ones, or at the bottom, in
  name order, and gets that place in `arranged` as the list first shows it (`arrangeNew`, which `serverView` calls,
  deferred with `task.defer` as it runs while the rows build). Without saving it, a second new group would sort by
  name next to the first instead of above or below it. That covers groups made in the section, by another app or an
  agent, or while another sort was picked. A rename keeps the place (`editGroup`), a delete drops it, so a new group
  by the same name is new, and archiving keeps it.
- **Pins:** pinned groups stay first, and each part is in its own order. Pinning a group in a manual order puts it
  last of the pinned ones, unpinning first of the others (`pinMove`): it moves as little as it can (the user's
  choice). Pins changed under another sort leave `arranged` as it is.
- **Dragging:** `dragHandle` on a hovered group's row, beside its ⋯ button, as on sessions (see
  [Sessions are dragged by a handle](drag-by-a-handle.md)). Only in a manual order, in the active list, not while
  searching, and only in a list of more than one group: search and the Archive view show part of a list. The handle
  carries `group\n` and the path (`GROUP_DRAG`), so a group's row tells it from a session's id. A drop on a row's top
  or bottom puts it above or below, on its middle (`inside`) in its place, below it when coming from above
  (`moveGroup` in `gui/groups.js`). A top-level group dropped onto Ungrouped goes last. A drop beside a group in
  another list does nothing (the user's choice, over moving the group there).
- **Rows that refuse a group** (the user asked, 2026-12-30): while a group is dragged, the rows a drop does nothing on
  set `disabled` on their drop zone (`refuses` in `gui/sidebar.js`): groups in another list, groups pinned when the
  dragged one isn't, or not when it is, and Ungrouped unless it's a top-level group that isn't pinned. The app reads
  it mid-drag: `onDragStart` sets `draggedRow`, the rows draw again (their version in the list says `-`), and the user
  saw no line on those rows. A dragged session is still taken by every group.
- **No demo scene** (the user's choice, 2026-12-29).
- **Credit:** the commit adding it credits guapisolo with `Co-authored-by`. On 2026-12-30, once 0.13.0 was out, the
  user had a comment posted on PR #3 pointing to it, without asking guapisolo to close the PR (the user took that
  out). The PR is still open: don't merge or close it yourself.
