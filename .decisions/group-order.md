# Group order belongs to the sidebar

2026-12-27. A drag changes where a group appears, leaving its path, context and session membership intact.
Keep full group paths in the server's desktop preferences. Only siblings compare their positions, so sorting one
level leaves untouched levels in name order. A rename moves the saved paths of the whole subtree.

Use the same [hover handle](drag-by-a-handle.md) as sessions. A group header accepts both kinds of drag, so its
drop zone distinguishes `group:` paths from session IDs. Dropping in the middle takes the target's old position.
Only the unfiltered active list offers handles for groups: a partial tree could hide a sibling the user is moving past.
