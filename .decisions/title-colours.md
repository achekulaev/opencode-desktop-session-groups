# Title colours

2026-12-17, commit `fff0e01`. The user's choice.

A session's or subagent's title takes the colour of its time on the right, from `recency()` in `gui/sidebar.js`, but
not the time's bold weight:

| Last did something | Colour |
| --- | --- |
| Under 15 minutes ago | `text-chrome`, the usual dark text; the time is bold for the first 5 |
| Earlier today | `text-muted` |
| A day to a week ago | `text-faint` |
| Over a week ago, when the time shows a date | `text-weaker` |

The open session's title is always `text-chrome`. So are running, unread and waiting sessions' titles, so they stand
out: the user asked only for the open one, and agreed to keep these dark. An archived session is drawn at half
opacity on top of that where it's mixed into the active list, such as search results; in the Archive view it's drawn
at full opacity so it can be read.

Unread and waiting titles are also `semibold`, as `.sf-session[data-unread] .sf-label` was before 0.8 (font-weight
600). The 0.8 rewrite dropped it and the user asked for it back on 2026-12-18. A running title isn't bold: its sweep
draws instead, as before. The time's bold weight still comes only from `recency()`.
