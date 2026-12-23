# The Unread group and the ⋮ menu

2026-12-22. The user's choices.

The toolbar's Refresh button gave way to a ⋮ button whose menu holds **Show Unread** or **Hide Unread**, then
**Refresh**. The menu is for more features later. While a newer version of the plugin is out, **Update Session
groups** heads it and a dot sits on the button: see [Updates from the section](plugin-updates.md). The icon is the
plugin's own `gui/icons/dots-vertical.svg`: the
app only has `outline-dots`, the horizontal ⋯, and the user wanted ⋮. The item has the app's `notifications` icon,
the Unread group's, and no tick (see [Menu icons](menu-icons.md)).

With Show Unread on (the `showUnread` pref, off by default), each server's tree starts with an Unread group:

- **What it holds:** root sessions that wait for an answer, run or are unread, not archived. They stay in their own
  groups too, so they show twice: the user picked that over moving them out. It hides while it holds nothing, while
  searching and in the Archive view.
- **Order:** waiting for an answer, then running, then unread, each newest first. The user asked for this; it isn't
  the groups' order, which puts unread with waiting. See `unreadRank` in `serverView` in `gui/sidebar.js`. From
  2026-12-23 (the user's choice), sessions with background work still running come between running and unread: see
  [Background work pulses the dot](background-work.md).
- **Its row:** the `notifications` icon, a chevron on hover, and its count. No sweep, spinner or question mark takes
  the count's place, since something in it nearly always runs. Collapsed, the count turns the unread colour while it
  hides something unread, as a group's does. It folds with `UNREAD` in the `collapsed` prefs. See `unreadRow`.
- **Its menu** (2026-12-22, the user changed this): it had none at first. Now a right-click, or the ⋯ button that
  takes the count's place on hover, as on other groups, opens a menu with **Hide Unread**, the same item as in the ⋮
  menu (`unreadToggle`).
- **Its sessions:** the usual session row, with its menu, but **Jump to group** in the menu in place of **Move to
  group…** (2026-12-23, see [The session menu](session-menu.md)). Their row keys start with `r\n`, apart from the same
  sessions' rows in their groups.
- **No drag handle** (2026-12-23, the user's choice): they had one at first, to be dragged onto a group. The user
  found it illogical in a group that only holds copies: a session is dragged from its own group or Ungrouped. See
  `dragHandle` in `sessionRow`.
- **Their subagents:** at first they had none and no chevron. From 2026-12-23 (the user asked, and chose this over
  sharing the state with the group's copy) each one's chevron shows its background work and subagents there,
  expanding on its own: `expandedInUnread` in `gui/server.js`, the `inUnread` argument of `isExpanded` and `toggle`,
  and `pushSubagents(..., true)` in `gui/sidebar.js`. Rows under them start with `r\n` too. Collapsed, a session there
  shows no subagents, not even the one you're reading, which its group's copy shows, so the group stays short.
- **Only what's still going on** (2026-12-23, the user's choice): there, a session lists all its background jobs (the
  server lists only running ones), but only the subagents that run, wait for an answer or have background work
  running, themselves or through one below them (`activeSubagents` and `goingOn` in `gui/sidebar.js`). Subagents have
  no unread state, so that adds nothing. The group's copy lists them all. The chevron shows only when there's
  something to list (`expandable(..., inUnread)`), so hovering a copy whose session goes on loads its subagents once
  (`subagents.load` in `gui/server.js`), where a group's row only probes whether there are any. Events keep a loaded
  list up to date. A subagent that finishes leaves the list.
- **The session you open stays:** a session you open while it's in the group stays there, at the place it had, once
  it's read, until you open another one (`kept` in `gui/sidebar.js`). Otherwise its row would leave from under the
  pointer. The demo marks a session read before `CurrentChanged` fires, so the handler looks the session up in
  `lastUnread`, the group as it was last built, not in its state now.
