# Rows push the line no further than 600 points

2026-12-21. The user's choice.

Expanding a group pushes the line under the list down to fit its rows, as the README says. It used to go as far as
`HEIGHT.max`, 1200 points, which is taller than the window. The list was then as tall as its rows, so it had nothing
to scroll, and its last rows, the line and the app's sidebar footer were cut off below the window: the user saw "the
list doesn't scroll". The Archive view still scrolled, likely as its rows didn't push the line that far.

- **What the app does:** `sidebar.section` gets no height (`SidebarSlotProps` has only `server` and `directory`), and
  the sidebar neither bounds nor scrolls its sections. `shrink: true` with `minH: 0` on the section, the body and the
  list didn't make the list fit: the sidebar's footer still went off the window. There's no layout event to measure
  the room either.
- **What to do:** rows push the line at most to `HEIGHT.grow` in `gui/prefs.js` (600), in `place()` in
  `gui/sidebar.js`. Only a drag takes the line further, up to `HEIGHT.max`, as the user sees where it goes.
- **Finding it:** reloading the plugin hides the bug, as the line starts again where the user dragged it. A probe
  text over the list with the rows' total, the list's height and `onScroll`'s `y/maxY` showed it. Wheel events posted
  with `CGEvent.postToPid` didn't scroll the list, so ask the user to scroll.

## If the app fixes it

If `SidebarSlotProps` gains a height (`strings -n 8 /Applications/OpenCode.app/Contents/MacOS/OpenCode | grep -n
"interface SidebarSlotProps"`), cap the push to the room the section has instead of `HEIGHT.grow`.
