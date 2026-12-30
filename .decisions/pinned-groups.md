# Pinned groups

2026-12-28, Desktop 2.6.7. The user's choices.

The user wanted some groups on top whatever **Sort groups by** picks (see [Sort groups by](group-sort.md)).

- **Where:** **Pin group** and **Unpin group** in a group's ⋯ menu, after Edit group…, before Archive group and Delete
  group… (`groupMenu` in `gui/sidebar.js`). The Archive view's menu keeps only Restore and Delete.
- **Order:** each list of groups shows its pinned groups first, then the others, each part in the order Sort groups by
  picked (`groupOrder` over `sortOrder` in `gui/groups.js`, from `buildTree`'s `pinned` option into
  `GroupNode.pinned`). By activity, a pinned group with no session is last of the pinned ones, but above all the
  others. The Unread group stays above them and Ungrouped at the bottom. The order and the pin show in every view: the
  active list, the Archive view and search results. In a manual order, pinning moves a group the least it can, and a
  group is dragged only among the pinned ones or the others: see [Manual group order](manual-group-order.md).
- **Subgroups:** they can be pinned too, and go first in their own group only. Their parent stays where its own pin
  and the sort put it. The user chose this over pinning only top-level groups, and over showing a pinned subgroup a
  second time at the top of the list.
- **Its look:** the plugin's own `folder-pinned.svg` and `folder-open-pinned.svg`: the folder with its bottom-right
  corner left open for a small pushpin, as the app's `folder-add-left` leaves it for its plus. The closed one follows
  the app's folder lines (from `folder-add-left`'s path), the open one the plugin's `folder-open.svg`. In list rows they
  go by `session-groups:folder-pinned` (see [Plugin icons in list rows](plugin-icons-in-list-rows.md)). Both were seen
  drawn in the app. On hover the fold chevron takes their place, as on every group. The tooltip's second line says
  **Pinned**.
- **Menu icons:** the plugin's `pin.svg` and `pin-slash.svg`. The app's icon names (`strings -a` on its binary, see
  [Background work](background-work.md)) hold no pin, though its own sidebar pins sessions. Both were seen drawn in the
  menu.
- **Saved with the app,** for each server, like collapsed groups: `pinned` in `PrefsValue` for the app's own server,
  `servers[key].pinned` for the others (`gui/prefs.js`; `isPinned` and `togglePinned` in `gui/actions.js`). Nothing
  on the server changes, so another computer connected to the same server has its own pins (the user's choice, over
  saving them on the server).
  - Renaming a group in Edit group… moves its pin and its subgroups' with it. Deleting it drops them, so a new group
    by the same name isn't pinned. Archiving keeps the pin. A group deleted from another app leaves its pin behind, as
    it leaves its collapsed mark.
- **Demo:** the overview scene pins Open source, so the README's screenshot shows a pinned folder (the user's choice:
  in the main scene, with no scene of its own). A scene's `pinned` lists group paths, checked by `sceneProblems` and
  applied to prefs in `gui/demo.js`.
