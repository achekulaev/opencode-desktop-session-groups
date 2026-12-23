# Checking a change in the app

2026-12-17.

`npm test` runs the sidebar in Node against a stand-in host, `test/host.cjs`. It catches wrong rows and props, but
not how the app draws them. Check anything the user will see in the app itself.

- **Reloading:** after a change to a file in `gui/`, the app usually asks the user to enable the plugin again. Ask
  them with the question tool and wait. The app sometimes reloads the plugin on its own as files change, so a
  half-done edit can show up in the app: don't leave one in place while you think.
- **One step at a time** (2026-12-22, the user's instruction): make all of a step's changes to `gui/` at once, then
  ask the user to enable the plugin and check it, and wait for their answer before the next step, even a small one
  such as a demo scene. Commit each step once they've seen it work. Tests and docs live outside `gui/` and don't
  reload the plugin. On 2026-12-22, after many `gui/` edits in a row and an icon file added and removed, enabling the
  plugin showed the toolbar with an empty list a few times, until the user opened Settings › Extensions › Plugins. The
  cause wasn't found; it didn't happen again once each step was a single edit and a check.
- **Testing old code:** to see a new test fail on the previous commit without touching `gui/`, run it in a copy:
  `git archive HEAD | tar -x -C <dir>`, copy the new test in, link `node_modules`, and run `node --test` there.
- **Screenshots:** capture only the OpenCode window, never the whole screen: the user's other apps, such as chats,
  show there (the user's choice, 2026-12-18). `screencapture -x -o -l <id> win.png` takes the window without its shadow, at 2× scale. The Swift tool
  `winid` in the session's temp folder prints the window's id and its bounds in points. If it's gone, write it again:
  about 10 lines that print `CGWindowListCopyWindowInfo` entries whose owner is `OpenCode`, at layer 0. `magick`
  crops and enlarges for a closer look.
- **Motion:** `screencapture -x -V <seconds> -R x,y,w,h out.mov` records, with `-R` set to the window's bounds from
  `winid`. ffmpeg is broken on this machine (a missing `libx265`), so pull frames with the Swift tool
  `extract-frames` (`./extract-frames <mov> <outdir> <fps>`), built from `frames.swift` in the session's temp folder.
  If it's gone, write it again: about 25 lines of `AVAssetImageGenerator` that writes a PNG at each step.
- **Probes:** to find out how the app behaves, add a temporary row of test nodes, marked `// PROBE: temporary`, to
  the section. Put it inside the list too if list rows might behave differently, as they did for
  [icons](plugin-icons-in-list-rows.md). Remove every probe before committing: `grep -n PROBE gui/`.
- **Pointer input:** the Swift tool `mouse` in the session's temp folder posts mouse events through the HID tap, at
  global points: `mouse click <x> <y>`, `mouse rclick <x> <y>`, `mouse drag <x1> <y1> <x2> <y2>`. It moves the real
  cursor, so ask the user to keep off the mouse. A window pixel in a capture is the window's origin from `winid` plus
  half the pixel. Click and drag only probe rows, at the top of the list, from a capture taken just before: real rows
  move as sessions run and finish. On 2026-12-23 a click meant for a probe folded one of the user's groups, and another
  opened a session. Have a probe log its events in a row of its own text. If the tool is gone, write it again: about
  40 lines of `CGEvent(mouseEventSource:mouseType:mouseCursorPosition:mouseButton:)` posted with `.cghidEventTap`.
- **Tests:** when the app does something the stand-in host doesn't, change `test/host.cjs` to do it too, so the next
  test catches it. Check that a new test fails on the old code by stashing the fix.
