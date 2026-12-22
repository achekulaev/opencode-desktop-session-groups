# Subagents are listed newest first

2026-12-22, the user's choice.

Under a session, its subagents are listed newest first by their last activity, the time their rows show: a run
starting or finishing. Ties go to the one that started last. Up to 0.10 they were listed oldest first, in the order
they started, and the user found a long list read upside down: the subagent just used sat at the bottom.

- **Code:** `newestFirst` in `gui/groups.js`, used by `byParent` in `gui/server.js` and `childrenOf` in `gui/demo.js`.
- **Not root sessions' order:** subagents have no unread or waiting rank first. A running subagent moves to the top
  when its run starts, since that's activity too.
- **Scenes:** a scene lists subagents in the order they started; the sidebar sorts them by their `ago`.
