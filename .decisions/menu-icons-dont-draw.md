# Menu icons don't draw

2026-12-17, Desktop 2.6.1.

The SDK types give a menu item an `icon` (`MenuEntry.icon` in `opencode.d.ts`), and the group, session and server
menus in `gui/sidebar.js` pass one to `Menu.OpenAsync`. Desktop 2.6.1 draws none of them: not the plugin's own icons,
and not the app's, such as `archive` or `trash`. The plugin's id in front of the name, which
[list rows need](plugin-icons-in-list-rows.md), doesn't help either. In 0.7 the menus had icons.

- **How it was found:** a screenshot of an open session menu showed only titles. The menus of the app's built-in
  plugins that `strings` on the app's binary shows pass no icons either, only titles.
- **What to do:** keep the icons in the menu items, so they show if a later Desktop draws them, and don't spend time
  on making them draw. After a Desktop update, open a menu to check, and fix this decision if they show.
