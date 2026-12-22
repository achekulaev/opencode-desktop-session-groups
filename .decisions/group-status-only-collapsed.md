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
- **On hover** (2026-12-21, the user's choice): a group, Ungrouped or server row shows only its `⋯` menu button in
  the count's place, as a session shows its menu in place of its time. It used to keep the count next to the button.
  A row with no menu, such as an active group that only holds archived sessions in the Archive view, keeps showing
  its count or spinner. See `groupEnd` in `gui/sidebar.js`.
- **The Unread group** (2026-12-22, the user's choice) always shows its count, collapsed too, and never a spinner,
  question mark or sweep. See [The Unread group](unread-group.md).
- **The question mark's size** (2026-12-22, the user's choice): in a count's place it's 18 points, the count's
  height, in an 18-point box (`COUNT_SLOT`). At 14, as by a session's title, its circle drew clearly smaller than the
  count beside other groups.
