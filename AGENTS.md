# Notes for agents

## Demo mode

Demo mode makes the Sessions panel show made-up groups and sessions instead of the user's own, so the user can take
screenshots of it. The panel works as usual, but everything stays in memory: nothing done in demo mode reaches the
user's sessions or the panel's saved state.

- **Turn it on:** `npm run demo`. OpenCode Desktop reloads the panel with the first scene in `src/demo/scenes.ts`. For
  another scene, run `DEMO_SCENE=<id> npm run demo`. The user can also switch scenes with **Show demo scene…** in the
  command palette.
- **Turn it off:** `npm run build`.

Both commands write `dist/gui-experimental.cjs`, the bundle the app loads from this folder. Demo mode stays on, across
app restarts too, until it's turned off. A running `npm run dev` rebuilds the bundle without demo mode on the next
change, so stop it first.

When a change adds or changes something the panel shows, show it in the made-up world in `src/demo/scenes.ts` too,
and add a scene when a screenshot needs one. Every build checks that the titles and groups a scene names exist.
