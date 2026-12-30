# The README's screenshot

2026-12-18, the user's choice.

`docs/screenshot.png` shows only the left sidebar, from the window's top edge down to just above the app's "Recent"
heading. The Recent list holds the user's real sessions, so it must stay out. Nothing of the session pane goes in it.

- **Scene:** `npm run demo` shows the overview scene. From 0.10.0 (2026-12-22, the user's choice) it has the Unread
  group on, so the README shows it, and from 2026-12-28 a pinned group, Open source. If the section's height was
  dragged, run **Show demo scene…** and pick the overview scene again: that puts the section back at its first height.
  Ask the user to keep the pointer off the sidebar while you capture it.
- **Its height** (2026-12-28): at its first height, 360 points, the list is shorter than its rows and scrolls to the
  current session, so the Unread group is out of sight above it. Rows that load don't push the line under the list
  (see [Rows push the line no further than 600 points](line-push-limit.md)). Drag the line down first, with the `mouse`
  tool from [Checking a change in the app](checking-changes-in-the-app.md), to 987 points below the window's top, where
  it was in the 0.10.0 shot: from 517 points, `mouse drag <x> <top+517.5> <x> <top+987.5>`. In demo mode that only
  changes the demo's height, not the user's. Find the line from pixel colours: a 2-pixel row of `(227, 229, 230)`.
- **Capture:** capture only the OpenCode window, never the whole screen, where the user's other apps show. See
  [Checking a change in the app](checking-changes-in-the-app.md) for `screencapture -l`. Save it under its own name
  and keep it until the user approves the crop: a later capture under the same name loses the one the user liked.
  Find the session pane's border on the right and the top of "Recent" from pixel colours, and crop from the window's
  top-left corner to them. The window's rounded corner comes out transparent. At the overview scene's first height
  the shot was 914×1335 pixels, `-crop 914x1335+0+0` of the window. With the Unread group (0.10.0) the section pushes
  "Recent" below a 1139-point-tall window, so the shot is the window's whole height, `-crop 914x2278+0+0`, down to
  Automations, with an empty gap above the line under the list, which the user chose to keep. The session pane's
  shadow started at x=916 then. On 2026-12-28 the user's sidebar was narrower and the shadow started at x=892, so the
  shot is `-crop 892x2278+0+0`: check where it starts each time.
- **README:** the `<img>` width is half the image's pixel width, since the screen is at 2× scale.
- **Desktop 2.7.0** (2026-12-30): the shot starts with the app's own rows, New session to Automations, then the line
  over the section. Below the line under the list, the app's "Projects" list holds the user's real projects, so crop
  just under that line. The window was 1209 points tall, and the overview scene's rows showed whole with no drag of
  the line, so the shot was `-crop 892x2306+0+0`: the line under the list at y=2266, its 2-pixel row of
  `(227, 229, 230)`, and the "Projects" heading's first ink at y=2345.
- **Before pushing:** show the user the new image, with `open docs/screenshot.png`, then commit it as `Update the
  README's screenshot`. Turn demo mode off first with `npm run build`.
