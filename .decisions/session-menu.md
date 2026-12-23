# The session menu

2026-12-23. The user's choices.

- **No Remove from group or File away in group…:** the user removed both, with their commands in the palette
  (`remove` and `file-away` in `gui/init.js`), as too rarely used to need their own items. **Move to group…** has
  **No group**, and **Archive** keeps a session in its group, so moving it and then archiving it does what File away
  did. Don't add a menu item or command that only joins two others without asking, and don't give one a name of its
  own, as "File away" was, when the actions it joins already have names.
- **In the Unread group:** a session's menu has **Jump to group** in **Move to group…**'s place, with its icon
  (`sessionMenu`'s `inUnread` in `gui/sidebar.js`). It opens the session's group and the groups above it, or
  Ungrouped (`expandTo` in `gui/actions.js`), and scrolls the session's row there into view through `reveal`, as the
  list scrolls to the session you open (`jumpToGroup`). The header's group button and the palette's **Move session to
  group…** still move a session from there.
- **Delete… with Option** (2026-12-23): Option (Alt) held as a session's menu opens, by right-click or its ⋯ button,
  adds **Delete…** right under **Archive**, with no separator between them (`sessionMenu`'s `alt`). The menu is built
  as it opens, from the event's `alt`: the app fills it in for `onContextMenu` and for a `menuTrigger` button's
  `onPress` (seen in Desktop 2.6.7), though the types don't say which events carry it. The user also asked for it to
  show when Option is pressed while the menu is open; that can't be done. `Menu.OpenAsync` has no way to change a menu
  once it shows, and the plugin sees no key while the menu has the keyboard (a frame's `keys` take no bare modifier
  anyway).
- **Deleting a running session stops it:** OpenCode 2.6.7's `Session.remove` interrupts the session and waits for it
  to go idle, cancels its background jobs and closes its model connection before deleting it, then removes its
  subagents the same way. Found in the server's bundle (`strings` on `Contents/Resources/opencode-cli`, search
  `Session.remove`). So **Delete…** needs no stop of its own first. **Archive** does need one:
  [Archiving stops a session's work](archive-stops-work.md).
