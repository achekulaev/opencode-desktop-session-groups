# A group's spinner shows only while it's collapsed

2026-12-17, the user's choice.

A group, Ungrouped or server row shows a spinner or question mark in its count's place, and its name sweeps, only
while it's collapsed. Collapsed, it sums up everything inside it, subgroups included. Open, it shows its count, and the
session rows under it show their own spinners: a second spinner on the group adds nothing.

- **Why it's written down:** the 0.8.0 rewrite for Desktop 2.6.1 made open groups show their subgroups' spinners too.
  0.7 was in between: an open group or Ungrouped showed one for the sessions directly in it, and only the server row
  waited until it was collapsed. The user chose collapsed-only for all of them, not 0.7's rule.
- **Where:** `pushGroup`, `pushUngrouped` and `pushSection` in `gui/sidebar.js` set `working` and `asking` only when
  the row isn't open, and the rows draw them as they are. The test is "a group shows a spinner while a session inside
  it runs, subgroups included, only while it's collapsed" in `test/gui.test.cjs`.
- **Not affected:** a session row still shows a spinner while one of its subagents runs, whether they're shown or
  not, as in 0.7.
- **Background work** (2026-12-23, the user's choice): while something inside only has background work running, a
  collapsed group, Ungrouped or server row sweeps its name but keeps its count. See
  [Background work pulses the dot](background-work.md).
- **On hover** (2026-12-21, the user's choice): a group, Ungrouped or server row shows only its `⋯` menu button in
  the count's place, as a session shows its menu in place of its time. It used to keep the count next to the button.
  A row with no menu, such as an active group that only holds archived sessions in the Archive view, keeps showing
  its count or spinner. See `groupEnd` in `gui/sidebar.js`.
- **The Unread group** (2026-12-22, the user's choice) never shows a spinner, question mark or sweep in its count's
  place, collapsed or not. On hover its ⋯ button takes the count's place, as on other groups. See
  [The Unread group](unread-group.md).
- **The question mark** (2026-12-22, the user's choices): a white `?` on a filled `status-warning` circle
  (`askingMark` in `gui/sidebar.js`), picked from a probe row of four candidates. The app's outline `help` icon was
  light and easy to miss. It's 14 points by a session's title, and 18, the count's height, in a count's place
  (`COUNT_SLOT`), so it doesn't look smaller than the counts beside other groups.
- **What waits for an answer** (2026-12-30, the user's request): a question form whose kind is in `QUESTION_KINDS`
  (`gui/server.js`), and a permission prompt, such as "Allow session_groups_move?". Before, a session waiting on a
  permission prompt showed only its spinner, and the user didn't know it waited. Prompts come from `permission.asked`
  (its `data.id`) and go with `permission.replied` (its `data.requestID`), and `GET /api/session/<id>/permission` lists
  the ones a running session already has when the window connects, as `/form` does for questions.
