# Archive is its own view

2026-12-19. The user's choice.

Archived sessions and groups were shown inline in the active list under the archive button's toggle, which made the
list grow without bound as archives accumulated. The user chose a dedicated **Archive view** that keeps the group tree
rather than a flat list:

- The archive button at the top of the section switches the whole list to the Archive view, and **Back to sessions**
  in its heading (or the button again) returns to the active list. The saved `showArchived` pref now says the
  Archive view is open; it no longer means inline archived rows.
- The heading (`archiveHeading` in `gui/sidebar.js`) sits over the virtual list, not as its first row. As a row, the
  list opened with the heading just out of sight above its top (2026-12-21, the user saw it), likely because the
  virtual list keeps the row at its top in place as rows change. Outside the list it stays in sight however far the
  archive scrolls. It takes its height and the body's gap from the list's, so the line under the list doesn't move
  when the view switches.
- Each view is its own `ui.virtualList` (`sg-list`, `sg-archive-list`) in its own keyed box (`sg-active-view`,
  `sg-archive-view`), so switching swaps one for the other and the new one opens at its top. With one list, the
  same group rows in both views changed in place while the rest animated out and in; the user asked for a calmer
  swap (2026-12-21). The new box fades in (`enter: "fade"`), and the old one leaves at once (`exit: "none"`), so the
  two never take room in the column together while one fades out. There's no fade on the first draw, or with
  reduced motion. The user wanted this in its own commit, to roll back if it doesn't feel right.
- **Back to sessions** is a `ui.frame` with the app's `chevron-left` icon and regular-weight text, not a `ui.button`:
  the user wanted it non-bold with a shallow `<` before it, and `ui.button` has no weight of its own.
- The Archive view builds the same group/subgroup tree from archived sessions and archived groups, adding the active
  ancestor groups that hold them, and hides groups with nothing archived. Archived sessions and groups are drawn at
  full opacity there: the view is read on purpose, unlike an archived search result mixed into the active list, which
  stays dimmed (`gui/sidebar.js`, `serverView`, `rows`, `archiveHeading`).
- Its collapsed groups and servers use keys prefixed with `ARCHIVE_KEY` in the shared `collapsed` and
  `collapsedServers` prefs, so folding the archive tree doesn't fold the active list and vice versa.
- Search in the Archive view looks through archived sessions and groups only. Search in the active list still finds
  archived sessions too, as before. Active group counts no longer include archived sessions.
- In the Archive view only archived groups have a menu (restore or delete); active parent groups are just containers
  there. New group in the toolbar is disabled while the Archive view is open.
- A new message brings an archived session back, with its archived group (2026-12-21, the user's choice). OpenCode
  2.6.6's server doesn't do it: `Session.prompt` never unarchives. The server half does it in a `prompt` hook in
  `src/index.ts`, which runs for every prompt: from the composer, from `ctx.session.prompt`, from agent tools and
  from automations. Subagent notices and other synthetic messages don't run it. The hook doesn't wait for the
  restore, so the prompt isn't held up. The section learns of it from `session.unarchived`. If OpenCode starts
  unarchiving on its own, the hook finds the session already restored and does nothing.
- **A session that never ran stays archived** (2026-12-30): `opencode run --archived` creates the session, archives it
  6 ms later, then sends its message, and OpenCode's memory maintenance does the same ("Memory maintenance", metadata
  `homeMemoryMaintenance`, in the server bundle). The hook brought those back into the list, so it now skips a session
  without `time.busy`. It reads the session before returning, as the message hasn't started it yet; checked with
  `opencode run --archived` (stayed archived) and a message sent to it afterwards (restored).
