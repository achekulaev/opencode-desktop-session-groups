# Menu icons draw from Desktop 2.6.6

2026-12-17, Desktop 2.6.1. Changed 2026-12-22, Desktop 2.6.6.

The SDK types give a menu item an `icon` (`MenuEntry.icon` in `opencode.d.ts`), and the group, session, server and
toolbar menus in `gui/sidebar.js` pass one to `Menu.OpenAsync`. Desktop 2.6.1 drew none of them: not the plugin's
own icons, and not the app's, such as `archive` or `trash`. Desktop 2.6.6 draws them: a screenshot of the toolbar's
⋮ menu showed the app's `refresh` and `notifications` icons in front of their titles.

- **Ticks:** `MenuEntry.checked` draws a tick at the right end of the item, not in front of it. The user didn't want
  one for Show Unread (2026-12-22): the item says **Show Unread** or **Hide Unread** instead, with an icon. The
  Unread grace period submenu ticks the one picked, as the user asked (2026-12-23). So does **Sync animations** while
  it's on, with an icon in front too (2026-12-23).
- **Submenus** (2026-12-23, Desktop 2.6.7): `MenuEntry.children` opens a submenu beside the item, with a chevron at its
  end. The item itself draws no icon, not the app's (`settings-gear`) nor the plugin's (`clock`), and its title starts
  where the other items' icons do, so it doesn't line up with their titles. A probe in the ⋮ menu showed it: the
  plugin's `clock` drew on plain items, both as `clock` and as `session-groups:clock`. Unread grace period keeps its
  icon (`graceIcon` in `gui/sidebar.js`) for when the app draws one, and so does **Sort groups by** (`SORT_ICON`).
  **If the app fixes it:** open ⋮ › Unread grace period after a Desktop update. If the clock shows, note the version
  here. A `separator` among `children` draws as a line in the submenu (2026-12-29, Sort groups by).
- **No detail on a submenu's item** (2026-12-28, Desktop 2.6.7): `MenuEntry.detail` draws in grey at the end of a plain
  item, as on Update Session groups, but not on an item with `children`. A screenshot of ⋮ › Sort groups by with
  `detail: "Recent activity"` showed nothing between its title and its chevron, so `sortItem` gives none. **If the app
  fixes it:** after a Desktop update, give `sortItem` `detail: SORT_TITLES[picked]` again and look at the menu. The user
  wants the current sort there, in grey (see [Sort groups by](group-sort.md)).
- **What to do:** give each menu item an icon, and check new ones in the app, as an icon the app can't find draws
  its default icon.
