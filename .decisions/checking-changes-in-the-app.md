# Checking a change in the app

2026-12-17.

`npm test` runs the sidebar in Node against a stand-in host, `test/host.cjs`. It catches wrong rows and props, but
not how the app draws them. Check anything the user will see in the app itself.

- **Reloading:** after a change to a file in `gui/`, the app usually asks the user to enable the plugin again. Ask
  them with the question tool and wait. The app sometimes reloads the plugin on its own as files change, so a
  half-done edit can show up in the app: don't leave one in place while you think.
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
- **Tests:** when the app does something the stand-in host doesn't, change `test/host.cjs` to do it too, so the next
  test catches it. Check that a new test fails on the old code by stashing the fix.
