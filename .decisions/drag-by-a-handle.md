# Sessions are dragged by a handle

2026-12-23, Desktop 2.6.7. PR #2 (grigoriyb) found it; probes confirmed it.

Up to 0.10.0 a session's whole row was a `ui.dragItem` around its `ui.frame`, as 0.7's web panel had a `draggable`
row with an `onClick`. In 2.6.7 that row never starts a drag, and nothing reports an error. The code hadn't changed
since 0.8.0, so the app changed. `npm test` couldn't tell, as the tests call `onDrop` themselves.

- **How it was found:** probe rows in the list, dragged and clicked with the `mouse` tool (see
  [Checking a change in the app](checking-changes-in-the-app.md)):
  - `dragItem > frame(onPress)`: a click runs `onPress`, but no drag starts. With `menuTrigger`, `onPress` runs on
    mouse-down, and still no drag starts.
  - `dragItem > canvas(onPointerDown, onPointerUp)`: the pointer events come, but no drag starts.
  - `dragItem > frame(onHover, onContextMenu)`: it drags, and hover and right-click work, but a click does nothing.
  - `frame(onPress) > dragItem`, `frame(onDrag) > dragItem`, `canvas(onPointerDown, onPointerUp) > dragItem`: it
    drags, but the outer node gets no press, drag or pointer event, so a click does nothing.

  Whatever handles the press keeps the whole gesture, so one spot can't both drag and click.
- **What's done instead:** `dragHandle` in `gui/sidebar.js`. On hover, the row's time gives way to a handle
  (`gui/icons/drag-handle.svg`, named with the plugin's id, as in [list rows](plugin-icons-in-list-rows.md)) beside the
  `⋯` button. Only the handle is the drag item, and it holds nothing pressable. A click on the rest of the row still
  opens the session, and a right-click opens its menu. The user chose a handle that shows on hover over PR #2's handle
  in every row, so titles keep their width at rest.
- **The handle stays under the drag:** `draggedRow` keeps the dragged row hot from `onDragStart` to `onDragEnd`, as
  `menuFor` keeps a row with an open menu. Otherwise, as the pointer leaves the row, the row would draw without the
  handle, and the drag item would go with it. A drop clears `draggedRow` too (`dropInto`), since once the row moves,
  its handle may never get its drag end.
- **Only groups take drops** (the user's choice, 2026-12-23): group and Ungrouped rows' drop zones, not sessions'
  rows. A session's row used to be a drop zone into its own group. The app draws a drop at a zone's top or
  bottom as a blue line along that edge, so between session rows it looked like a place to put a session in order.
  The line still shows, along the nearest group row's edge, while the pointer is over a session's row, which isn't a
  drop zone (the user's screenshot, a line under the Devpods group with the pointer on the session below it). A drop
  there still goes into that group, as `dropInto` ignores `placement`. The zones' props have no way to turn the line
  off.
- **Not in the Unread group** (2026-12-23, the user's choice): its rows are copies of sessions in their groups, so they
  show no handle. See [The Unread group](unread-group.md).
- **Groups too, in a manual order** (2026-12-29): a group's row gets the same handle, carrying `group\n` and its path.
  While one is dragged, the rows that can't take it set `disabled` on their drop zones, and the app draws no line
  there. See [Manual group order](manual-group-order.md).

**If the app fixes it:** in a newer version, try a probe `dragItem > frame(onPress)`. If it drags and a click still
runs `onPress`, the whole row can be the drag item again, as up to 0.10.0, and the handle can go.
