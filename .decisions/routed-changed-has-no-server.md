# RoutedChanged's session has no serverId

2026-12-18, Desktop 2.6.4 (plugin contract 1.22).

The types say `Sessions.RoutedChanged` passes a `Session`, but in 2.6.4 the object it passes holds only `busy`,
`cost`, `directory`, `id`, `status`, `title` and `version`: no `serverId`. `Sessions.Routed()` still returns the whole
session. Found with a probe that listed the argument's keys, after the open session's highlight went away once the
user opened another session: the sidebar kept `{ server: undefined, id }` as the current session, which matched no
server.

- **What to do:** in a `RoutedChanged` handler, ignore the argument and read `Sessions.Routed()`, as
  `createLiveWorld()` in `gui/state.js` does. Most of the app's own plugins in its binary do the same.
- **Test:** "the session opened last is drawn as selected" in `test/gui.test.cjs` fires the signal with such a
  session.
