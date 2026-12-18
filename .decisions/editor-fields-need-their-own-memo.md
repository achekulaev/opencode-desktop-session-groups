# A field needs its own memo

2026-12-17, commit `bb74870`.

A `ui.field` takes its text, caret and focus from an `Editor` made with `ctx.CreateEditor`. The app keeps the typing,
but shows it only when the plugin draws the field again. The section was one `view.Memo` versioned on the data and on
hovering, so it never drew again for typing or focus, and the search field took no typing at all.

- **What to do:** put a field in a memo whose version includes its editor's `Version()`, which changes with the text,
  selection and focus. The app's own fields do the same. Keep the list in a memo of its own, so typing doesn't build
  the list again. See `render` in `createSidebar` in `gui/sidebar.js`, and the dialog in `gui/dialog.js`.
- **Test host:** the stand-in `view.Memo` in `test/host.cjs` used to build every time, which hid this. It now keeps
  what it built until the version changes, as the app's does, and its editor's version follows focus too.
