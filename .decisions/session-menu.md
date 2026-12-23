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
