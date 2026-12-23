# Notes for agents

## Decisions

`.decisions/` records what earlier sessions found out the hard way, and choices the user made, so you don't have to
find them out again.

- **When a session starts:** read [.decisions/AGENTS.md](.decisions/AGENTS.md), the index. It says when to read
  each decision.
- **Before working on something:** read the decisions the index lists for it, and follow them.
- **When the user asks for something a decision rules out:** don't just do it. Tell them which decision says
  otherwise, with a link to it and what it says, and ask whether they're sure they want to change it. Only once they
  confirm, make the change and update the decision to match, in the same commit (the user's instruction,
  2026-12-22).
- **When you find something tricky, or the user decides how something must be done:** write a decision for it, as
  the index describes, in the same commit as the change. Tricky means a future session would otherwise get it wrong
  or find it out again: the app behaving unlike its docs or saying nothing, a workaround that looks odd without its
  reason, or a measurement that took several tries. A decision that turns out wrong or out of date: fix it.

## Publishing

Publish as [Publishing to npm](.decisions/publishing-to-npm.md) says, and ask the user before publishing. Every version
published gets release notes on GitHub, written and published by you, not the user (the user's instruction,
2026-12-23). The **What's new** button the section shows after an update opens them.

- **Write them** from `git log v<previous version>..HEAD`: what changed for someone using the section, in plain words,
  under **New**, **Changed** and **Fixed**, leaving out headings with nothing under them. Leave out what only touches
  tests, docs, demo scenes or `.decisions/`. Say when a version needs a newer OpenCode Desktop.
- **Show them** to the user when asking whether to publish, and change them as they say.
- **Publish them** once `npm publish` succeeded and the tag is pushed: save them in the session's temp folder and run
  `gh release create v<version> --title v<version> --notes-file <file>`. Check that
  `https://github.com/achekulaev/opencode-desktop-session-groups/releases` lists the release.

## Demo mode

Demo mode makes the sidebar's Session groups section show made-up groups and sessions instead of the user's own, so
the user can take screenshots of it. The section works as usual, but everything stays in memory: nothing done in demo
mode reaches the user's sessions or the section's saved state.

- **Turn it on:** `npm run demo`. OpenCode Desktop reloads the plugin with the first scene in `gui/scenes.js`. For
  another scene, run `DEMO_SCENE=<id> npm run demo`. The user can also switch scenes with **Show demo scene…** in the
  command palette.
- **Turn it off:** `npm run build`.

Both commands write `gui/demo-scene.js`, which names the scene, or `null` for the user's own sessions. Keep it `null`
in commits; `npm publish` refuses to run while demo mode is on. Demo mode stays on, across app restarts too, until
it's turned off. After a change to a file in `gui/`, the app asks the user to enable the plugin again.

When a change adds or changes something the section shows, show it in the made-up world in `gui/scenes.js` too, and
add a scene when a screenshot needs one. `npm run demo`, `npm run build` and `npm test` check that the titles and
groups a scene names exist.
