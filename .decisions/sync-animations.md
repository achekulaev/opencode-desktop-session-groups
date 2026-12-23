# Sync animations

2026-12-23. When it shows and how it looks are the user's choices; how it works was measured in the app.

**Sync animations** in the toolbar's ⋮ menu, before **Refresh**, makes every spinner turn in step with the others,
every running title's sweep cross in step, and every pulsing dot pulse in step. It's a checkmark item, off by default
(the `syncAnimations` pref), with the app's `outline-wave-audio` icon, which the user picked from a probe list in the
menu. With it off, each animation runs from when it appeared, as before.

- **Why they drift:** the app starts a `loop` (`slide`, `blink`) and `ui.loader`'s turn as the node first shows. Rows
  that start running at different times run out of step. They only lined up after a reload, when every row showed at
  once.
- **How it works:** a clock for each kind, `spin` every `SPIN_PERIOD` (0.9 s), `sweep` every `SWEEP.period` and `pulse`
  every `PULSE_PERIOD` (both 1.73 s), counted from when the option turned on (`syncAnimations`, `onClock` and `beatKey`
  in `gui/sidebar.js`). On each beat, that kind's nodes take a new key (`spin:<n>`, the band layers'
  `<tone>:<n>`, `pulse:<n>`), so the app starts them all again together. Animations already in step are at the end of
  a loop by then, so the restart doesn't show; one that showed since jumps into step. Only rows that had something on
  that beat are built again: `renderRow` records them in `beating`, and their `rowVersions` entry takes the beat.
  Turning it on starts the clocks over and builds the list again, which brings everything into step at once.
- **The spinner's turn, measured:** frames of a screen recording put `ui.loader`'s turn at 0.904 to 0.908 s, at a
  steady speed. With a 0.9 s beat, a restart moves it by about 3°, which can't be seen. Recordings with the option on
  showed four spinners within a few degrees of each other, and four sweeps at the same place in their texts.
- **Not shaders:** a `ui.shader` with `clock: true` could read one clock for every node. But it can't draw in a
  `ui.virtualList` row: `renderRow` runs outside the plugin's render, and the app answers "ui.shader draws only while a
  plugin renders". Shaders also need contract 1.22 (Desktop 2.6.4) and the `shaders` capability, which the user would
  have to approve. The user found it overkill.
