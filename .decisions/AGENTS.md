# Decisions

Each file here records one thing a future session would otherwise have to find out again: how the app behaves where
its docs say otherwise or say nothing, a workaround and why it's needed, or a choice the user made to do something
one way and not another. Read this index when a session starts, then only the decisions that touch the task.

| Decision | Read it when |
| --- | --- |
| [Desktop 2.6.1 rewrite](desktop-2-6-1-rewrite.md) | Working anywhere in `gui/`, or wondering why there's no Electron or `.tsx` code |
| [Where the section sits](sidebar-position.md) | Moving the section in the sidebar, using `sidebar.header`, changing the line over the section, the space around the search field or the rows' left padding, or Desktop has a new version |
| [Checking a change in the app](checking-changes-in-the-app.md) | Any change to what the section shows, before telling the user it works |
| [Plugin icons in list rows](plugin-icons-in-list-rows.md) | Using an icon from `gui/icons/`, or an icon draws as a plain closed folder |
| [Menu icons draw from Desktop 2.6.6](menu-icons.md) | Changing a menu, adding a submenu, or a menu shows no icons or a tick |
| [A field needs its own memo](editor-fields-need-their-own-memo.md) | Adding or changing a `ui.field`, or a `view.Memo` around one |
| [The running sweep](running-sweep.md) | Changing how running rows look, or using `ui.shimmer` or a `slide` loop |
| [Sync animations](sync-animations.md) | Changing a spinner, sweep or pulse, adding an animation, keying a node with a `loop`, or using `ui.shader` |
| [Background work pulses the dot](background-work.md) | Changing how running, idle or unread sessions look, background work rows, the server's background jobs, or picking one of the app's icons |
| [A group's spinner shows only while it's collapsed](group-status-only-collapsed.md) | Changing when a group, Ungrouped or server row shows a spinner, question mark, sweep, count or menu button, or what counts as waiting for an answer |
| [Title colours](title-colours.md) | Changing a session's or subagent's title or time colour, or a title's weight |
| [Subagents are listed newest first](subagent-order.md) | Changing the order of a session's subagents |
| [Archive is its own view](archive-view.md) | Working on archived sessions or groups, the archive button, or archive search |
| [Archiving stops a session's work](archive-stops-work.md) | Changing what archiving or deleting a session or a group does, its confirmation, the archive tool's permission prompt, or `session.archived` handling |
| [The Unread group and the ⋮ menu](unread-group.md) | Working on the Unread group, Show Unread, the toolbar's ⋮ menu, or how long a read session stays there |
| [Sort groups by](group-sort.md) | Changing the order groups are listed in, Sort groups by, or PR #3 |
| [Manual group order](manual-group-order.md) | Changing the manual orders, dragging groups, the `arranged` prefs, or which rows take a dragged group |
| [Pinned groups](pinned-groups.md) | Changing Pin group, how pinned groups are ordered or look, or where pins are saved |
| [The session menu](session-menu.md) | Changing a session's menu, adding a menu item or command, or reading a modifier key as a menu opens |
| [RoutedChanged's session has no serverId](routed-changed-has-no-server.md) | Using `Sessions.RoutedChanged`, the open session isn't highlighted, or Desktop has a new version |
| [Sessions are dragged by a handle](drag-by-a-handle.md) | Changing a session's row or how it's dragged, a row can't be dragged, or Desktop has a new version |
| [Row spacing lives in the rows](row-spacing-in-rows.md) | Changing the space between rows, or the list's height |
| [Rows push the line no further than 600 points](line-push-limit.md) | Changing how far rows push the line under the list, or the list doesn't scroll |
| [Rows move only inside a press](rows-move-inside-a-press.md) | Animating rows as they move, come or go in the list, or using `layout`, `matched`, `enter` or `exit` |
| [Publishing to npm](publishing-to-npm.md) | Bumping the version, tagging or publishing |
| [Install with @latest](install-with-latest.md) | Changing the install or update steps, or publishing a version that needs a newer Desktop |
| [Updates from the section](plugin-updates.md) | Changing the ⋮ button's dot, Update Session groups, how updates are found, or the server part's `latest` |
| [Agent tool settings](agent-tool-settings.md) | Changing Settings › Session groups, its entry in the ⋮ menu, the agent tools, the `options` storage or RPC, or anything that must reach every copy of the server part |
| [Agent tool permissions](agent-tool-permissions.md) | Changing which permission a tool checks, its resource or prompt, or how to keep tools from agents through config |
| [The README's screenshot](readme-screenshot.md) | Taking or replacing a screenshot of the section |
| [Unload a test folder before deleting it](unload-test-folders.md) | Running `opencode run` or a session in a folder of its own, or deleting such a folder |

## Writing one

Write a decision when you find something tricky, such as the app behaving unlike its docs or a workaround that looks
odd without its reason, or when the user decides something must be done a certain way. Add it in the same commit as
the change it explains, and add a line to the table above that says when to read it.

- **File:** a short slug, such as `plugin-icons-in-list-rows.md`.
- **Content:** the date, what was found or decided, how it was found out, and what to do because of it. Name the code
  it applies to. Keep it short: a future session reads it before working, not as history.
- **App bugs:** when the app seems to have a bug its developers may fix, such as behaving unlike its own types or
  docs, add a note to yourself under **If the app fixes it**: how to check whether a newer version fixed it, and what
  to do then. That can be removing the workaround, or keeping it when it does no harm.
- **Changed later:** edit the decision rather than adding a second one, and keep what's still true.
