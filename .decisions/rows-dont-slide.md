# Rows don't slide to a new place

2026-12-28, Desktop 2.6.7.

The user asked for a session leaving the Unread group to slide down to its new place, not jump there. `layout: true`
("Animates layout bounds changes") on each Unread row's box, `slot()` in `gui/sidebar.js`, changed nothing: the row
still jumped. The `ui.virtualList` places its rows itself, so a row's box keeps its bounds inside its cell as the row
moves to another index. No built-in plugin uses `layout` or `matched` either. The user chose not to go further, so
the row jumps.

- **What to do:** don't try `layout: true` on list rows again. `matched` (matched geometry) wasn't tried and may
  behave differently.

## If the app fixes it

When Desktop's types for `ui.virtualList` mention animating moved rows, or a newer Desktop's built-in plugins use
`layout` in a list, put `layout: true` on rows whose key starts with `r\n` in `slot()` and ask the user to check.
