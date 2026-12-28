# Rows move only inside a press

2026-12-28, Desktop 2.6.7. The user's choice.

The user asked for a session leaving the Unread group to slide down to its new place, not jump there, as rows do
when a group folds.

- **What made the difference:** folding a group changes the rows inside the press on its row. A session started
  leaving only in the `CurrentChanged` handler, once the app said the other session was open, and nothing done there
  animated. Now a session row's `onPress` in `sessionRow` moves the Unread group at once: it sets `opening` and calls
  `arrive()` in `gui/sidebar.js`, then `notify()`, before `server.open`. `rows()` reads `opening` in place of the
  current session until `CurrentChanged` clears it, or it would keep the session you left as the one you read.
- **What the rows carry:** before the press made the change, each of these alone, then all of them together, changed
  nothing: a key of its own for a leaving session (`\nleft` in `pushUnread`), and on every Unread row's box in
  `slot()` `layout: true`, `matched` (the key without `\nleft`), `exit: "fade"`, and `enter: "fade slide-down"` on a
  leaving one. With the press, the user saw it animate, quickly, and chose to keep it all over testing which parts it
  needs.
- **What still jumps:** a session opened from anywhere but the list's session rows, such as a tab, or a subagent row.
- **What to do:** to animate a change in the list, make it inside a press on the section's own nodes. A change from
  an app event or a `task.delay` doesn't animate.
