# The README's screenshot

2026-12-18, the user's choice.

`docs/screenshot.png` shows only the left sidebar, from the window's top edge down to just above the app's "Recent"
heading. The Recent list holds the user's real sessions, so it must stay out. Nothing of the session pane goes in it.

- **Scene:** `npm run demo` shows the overview scene. If the section's height was dragged, run **Show demo scene…**
  and pick the overview scene again: that puts the section back at its first height. Ask the user to keep the
  pointer off the sidebar while you capture it.
- **Capture:** `screencapture -x` the whole screen into its own file, and keep it until the user approves the crop.
  A later capture under the same name loses the one the user liked. Find the window's left and top edges, the
  session pane's border on the right and the top of "Recent" from pixel colours, and crop between them. The 0.8.3
  shot is 914×1532 pixels.
- **README:** the `<img>` width is half the image's pixel width, since the screen is at 2× scale.
- **Before pushing:** show the user the new image, with `open docs/screenshot.png`, then commit it as `Update the
  README's screenshot`. Turn demo mode off first with `npm run build`.
