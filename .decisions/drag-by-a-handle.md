# Sessions are dragged by a handle

2026-12-22, Desktop 2.6.7.

A session's row used to be wrapped in a `ui.dragItem`. In Desktop 2.6.7 that never starts a drag: the row's `ui.frame`
has an `onPress`, and an element that takes presses inside a drag item keeps the press for itself. Nothing reports an
error, and `npm test` can't tell, as the tests call `onDrop` themselves.

- **How it was found:** a test plugin in the sidebar with four drag items, dragged by a script in the app. The two
  whose row had no `onPress` dropped on the target; the two whose row had one did nothing, in a drop zone or not.
- **Why not the other way around:** with the drag item inside the pressable row, dragging works, but a click on the
  drag item no longer reaches the row's `onPress`. So the drag item is only as big as a handle, `HANDLE` in
  `gui/sidebar.js`, and clicks on the rest of the row still open the session.
- **What to do:** keep anything with an `onPress` out of a drag item. Keep the handle in every session row, not only
  in the hovered one.

**If the app fixes it:** wrap the row in the drag item again in a newer version and drag it in the app. If that works
and a click still opens the session, the handle can go, or stay as a hint that rows can be dragged.
