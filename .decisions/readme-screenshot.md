# The README's screenshot

2026-12-18, the user's choice.

`docs/screenshot.png` shows only the left sidebar, from the window's top edge down to just above the app's "Recent"
heading. The Recent list holds the user's real sessions, so it must stay out. Nothing of the session pane goes in it.

- **Scene:** `npm run demo` shows the overview scene. From 0.10.0 (2026-12-22, the user's choice) it has the Unread
  group on, so the README shows it. If the section's height was dragged, run **Show demo scene…**
  and pick the overview scene again: that puts the section back at its first height. Ask the user to keep the
  pointer off the sidebar while you capture it.
- **Capture:** capture only the OpenCode window, never the whole screen, where the user's other apps show. See
  [Checking a change in the app](checking-changes-in-the-app.md) for `screencapture -l`. Save it under its own name
  and keep it until the user approves the crop: a later capture under the same name loses the one the user liked.
  Find the session pane's border on the right and the top of "Recent" from pixel colours, and crop from the window's
  top-left corner to them. The window's rounded corner comes out transparent. At the overview scene's first height
  the shot was 914×1335 pixels, `-crop 914x1335+0+0` of the window. With the Unread group (0.10.0) the section pushes
  "Recent" below a 1139-point-tall window, so the shot is the window's whole height, `-crop 914x2278+0+0`, down to
  Automations, with an empty gap above the line under the list, which the user chose to keep. The session pane's
  shadow starts at x=916.
- **README:** the `<img>` width is half the image's pixel width, since the screen is at 2× scale.
- **Before pushing:** show the user the new image, with `open docs/screenshot.png`, then commit it as `Update the
  README's screenshot`. Turn demo mode off first with `npm run build`.
