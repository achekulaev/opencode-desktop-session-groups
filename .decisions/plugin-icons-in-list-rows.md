# Plugin icons in list rows

2026-12-17, version 0.8.1.

The plugin ships its own icons as `gui/icons/<name>.svg`. The SDK types say the plugin's own icons go by their file
name, `folder-open`, wherever the plugin names an icon. That's true for nodes the section draws itself, but not for
the rows of a `ui.virtualList`. There an icon is found only by its name with the plugin's id,
`session-groups:folder-open`. An icon the app can't find draws as its default icon, which looks like the closed
`folder`. So from 0.8.0 every open group showed a closed folder, and nothing reported an error.

- **How it was found:** a probe row of test icons above the search field drew `folder-open` under every name. The
  same row inside the list drew it only as `session-groups:folder-open`.
- **What to do:** in list rows, name the plugin's own icons as `` `${ctx.id}:<name>` ``. See `folderOpen` in
  `gui/sidebar.js`. The app's own icons, such as `folder`, need no prefix.
- **Test:** the overview test in `test/gui.test.cjs` checks an open group's icon name, as the stand-in host can't
  tell whether an icon draws.
