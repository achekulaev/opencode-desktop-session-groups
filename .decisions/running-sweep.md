# The running sweep

2026-12-17, commit `b22265e`.

A running session, subagent, collapsed group, Ungrouped or server row shows its text with a lighter band sweeping
across it. The user chose how it looks: the text stays in its usual dark colour, the band is lighter, about 96 points
wide, and crosses in 1.73 seconds.

- **Why it's our own:** the app's `ui.shimmer` ignores its `color` prop. It always fades gray to black, so it can only
  brighten dimmed text, not lighten dark text.
- **How `slide` moves:** measured in the app, `loop: "slide:<s>:<dx>:<dy>"` moves a box by `dx` times its own width,
  not by points. It eases in and out, and starts again every `s` seconds.
- **How the band works:** `shimmer()` in `gui/sidebar.js` stacks the text with two layers, the band's edges in
  `text-faint` and its core in `text-weaker`. Each layer is a clipped box that slides across, holding a lighter copy
  of the text in a box `travel` wide that slides back by `-1`, so the copy's letters stay over the text's. `SWEEP`
  sets the speed (`period`) and the width (`edge`, `core`).
- **No ellipsis:** the copies can't know where an ellipsis would go, so a running title doesn't truncate with "…".
  The box around it clips it short of the time instead. The user accepted this.
- **Reduced motion:** with `view.reducedMotion` the text shows without the band. It's in the memo and list versions.
