# Menu icons draw from Desktop 2.6.6

2026-12-17, Desktop 2.6.1. Changed 2026-12-22, Desktop 2.6.6.

The SDK types give a menu item an `icon` (`MenuEntry.icon` in `opencode.d.ts`), and the group, session, server and
toolbar menus in `gui/sidebar.js` pass one to `Menu.OpenAsync`. Desktop 2.6.1 drew none of them: not the plugin's
own icons, and not the app's, such as `archive` or `trash`. Desktop 2.6.6 draws them: a screenshot of the toolbar's
⋮ menu showed the app's `refresh` and `notifications` icons in front of their titles.

- **Ticks:** `MenuEntry.checked` draws a tick at the right end of the item, not in front of it. The user didn't want
  one for Show Unread (2026-12-22): the item says **Show Unread** or **Hide Unread** instead, with an icon.
- **What to do:** give each menu item an icon, and check new ones in the app, as an icon the app can't find draws
  its default icon.
