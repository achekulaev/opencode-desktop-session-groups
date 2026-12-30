# The Unread group and the ⋮ menu

2026-12-22. The user's choices.

The toolbar's Refresh button gave way to a ⋮ button whose menu holds **Show Unread** or **Hide Unread**, then
**Sort groups by** (see [Sort groups by](group-sort.md)), then **Sync animations** (see
[Sync animations](sync-animations.md)) and **Refresh**, and last, after a separator, **Settings…** (see
[Agent tool settings](agent-tool-settings.md)). The menu is for more features later.
While a newer version of the plugin is out, **Update Session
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
  it's read, while you read it (`kept` in `gui/sidebar.js`). Otherwise its row would leave from under the pointer. The
  demo marks a session read before `CurrentChanged` fires, so the handler looks the session up in `lastUnread`, the
  group as it was last built, not in its state now.
- **Then the grace period** (2026-12-23, the user's choices): once you open another session, the one you read stays
  for the Unread grace period while nothing goes on in it (`leaving` in `gui/sidebar.js`). Opening it again starts
  that over when you leave it again. It moves below the unread sessions, with the others leaving, newest first
  (`LEAVING_RANK`), whatever it was when you opened it: at first it kept its place, so a session that finished while
  you read it sat among the running ones, above them when newer, and the user wanted it below them. A session running or with background work stays for that, with no
  wheel. **Mark as read** from the menu takes a session out at once, as the user chose: only leaving one starts the
  grace period. That goes for a leaving session and the one you're reading too (`markRead` in `gui/sidebar.js`): at
  first one marked unread and then read again stayed, kept or with its time still running, and the user found that
  wrong. It lets go once the session is read, as `rows()` keeps the session you're reading while it's in the group.
  They're kept in memory only: a reload of the plugin forgets them, which the user accepted.
  - **Unread grace period** in the ⋮ menu and the Unread group's `⋯` menu, right after Hide Unread, opens a submenu:
    15 mins, 5 mins, 1 min, None, with the app's tick (`checked`) by the one picked, as the user asked here. It's the
    `unreadGrace` pref, in minutes, 5 by default (`GRACE_MINUTES` in `gui/prefs.js`). The ⋮ menu shows it only while
    the Unread group shows. A leaving session keeps when you left it, not when it goes, so a new pick applies to the
    sessions already leaving: None takes them out at once. With None nothing leaves late: a session goes as you leave
    it, as before the grace period. Its icon is the plugin's own `gui/icons/clock.svg`, as the app has no clock, but
    Desktop 2.6.7 draws no icon on an item with a submenu: see [Menu icons](menu-icons.md).
  - **The wheel:** at the row's end, so it doesn't move as the `⋯` button shows left of it on hover: the user found it
    jumpy left of the time, whose width varies. From 2026-12-28 (the user's choice) a leaving session shows no time
    there, only the wheel, as the time confused them for a session already read. Its row's right padding is 2 points
    less than other rows' (`pr` in `sessionRow`), so the wheel's 20-point box centres it on the 16-point spinners of
    the rows around it, as the user asked. It's `ui.progressCircle` from 100 down to 0,
    redrawn each second by the `countdown` signal and the row's `rowVersions` entry, not by building the list again.
    No wheel while you read the session. Its tooltip, `Leaving Unread in 4m 05s.` then `Click to dismiss it now.`,
    updates while it shows. Pressing it takes the session out. Its 20-point round box takes `surface-press` on hover,
    as the user asked for a hint that it can be pressed.
  - **The spinner's look, measured** from screenshots of a probe row: `ui.loader({ size: 14 })` draws its arc in
    exactly `icon-weak`, and its track a shade lighter than `border-base`, the nearest token. A ring with `size` 14
    draws about `size` plus its stroke across, so `size: 12, strokeWidth: 2` covers what the 14-point spinner does,
    13.5 points with a stroke of almost 2 (`WHEEL`).
  - **Faded title** (2026-12-28, the user's choice): a leaving session's title there is `text-weaker`, the colour of
    sessions over a week old (see [Title colours](title-colours.md)), only on its copy in the Unread group. It was
    italic at first, as an experiment (`ui.rich` with one italic segment, as `ui.text` has no italic); the user
    preferred the colour.
  - **Demo:** the `leaving` scene's sessions were left 1 and 3 minutes ago (`leaving` in `gui/scenes.js`), through
    `Applied` and `setLeaving`.
  - **Its move animates** when you leave it by pressing another session's row: see
    [Rows move only inside a press](rows-move-inside-a-press.md).
