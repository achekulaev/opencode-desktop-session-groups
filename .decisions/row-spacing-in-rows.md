# Row spacing lives in the rows

2026-12-17, commit `7913f35`.

The space between rows used to be the list's gap. As a group collapses, the app animates its rows out, but each row's
gap stayed behind, so the rows under it jumped up once the row was gone. Now each row holds the space above it:
`rows()` in `gui/sidebar.js` sets `row.top` to `GAP` for every row but the first, and `slot()` pads the row's box by
it. So a row takes its space with it as it goes.

- **What to do:** don't put a `gap` back on the list. A row's full height is `row.height + row.top`. The line under
  the list adds them up, and so does `rowsHeight` in `test/gui.test.cjs`.
