const test = require("node:test");
const assert = require("node:assert/strict");
const groups = require("../gui/groups.js");

test("normalizePath trims each part and drops empty ones", () => {
    assert.equal(groups.normalizePath(" Work / Client //Q3 "), "Work/Client/Q3");
    assert.equal(groups.normalizePath(" / "), undefined);
});

test("readGroup reads the group, and where groups were kept when they were called folders", () => {
    assert.equal(groups.readGroup({ "session-groups": { group: "Work/Client" } }), "Work/Client");
    assert.equal(groups.readGroup({ "session-folders": { folder: "Old" } }), "Old");
    assert.equal(groups.readGroup({ other: 1 }), undefined);
});

test("writeGroup keeps other metadata and drops the old key", () => {
    assert.deepEqual(groups.writeGroup({ other: 1, "session-folders": { folder: "Old" } }, "New"), {
        other: 1,
        "session-groups": { group: "New" },
    });
    assert.deepEqual(groups.writeGroup({ other: 1, "session-groups": { group: "A" } }, undefined), { other: 1 });
});

test("buildTree nests groups, counts sessions and sorts by rank, then by activity", () => {
    const sessions = [
        { id: "a", title: "A", directory: "/", updated: 1, group: "Work/Client" },
        { id: "b", title: "B", directory: "/", updated: 3, group: "Work/Client" },
        { id: "c", title: "C", directory: "/", updated: 2, group: "Work/Client" },
        { id: "d", title: "D", directory: "/", updated: 5 },
    ];
    const tree = groups.buildTree(["Empty", "Work"], sessions, { rank: (entry) => (entry.id === "a" ? 0 : 1) });
    assert.deepEqual(
        tree.roots.map((node) => node.path),
        ["Empty", "Work"],
    );
    const client = tree.roots[1].groups[0];
    assert.equal(client.path, "Work/Client");
    assert.deepEqual(
        client.sessions.map((entry) => entry.id),
        ["a", "b", "c"],
    );
    assert.equal(tree.roots[1].count, 3);
    assert.deepEqual(
        tree.ungrouped.map((entry) => entry.id),
        ["d"],
    );
    const pruned = groups.buildTree(["Empty", "Work"], sessions, { prune: true });
    assert.deepEqual(
        pruned.roots.map((node) => node.path),
        ["Work"],
    );
});

test("sorting names compares numbers as numbers and ignores case", () => {
    assert.deepEqual(["b", "Item 10", "item 9", "A"].sort(groups.compareNames), ["A", "b", "item 9", "Item 10"]);
});

/** Each list of groups' paths, by parent: the top level's under "", then each group's subgroups under its path. */
function groupLists(/** @type {{ roots: any[] }} */ tree) {
    /** @type {Record<string, string[]>} */
    const lists = { "": tree.roots.map((node) => node.name) };
    /** @param {any} node */
    const visit = (node) => {
        if (node.groups.length > 0) lists[node.path] = node.groups.map((/** @type {any} */ child) => child.name);
        node.groups.forEach(visit);
    };
    tree.roots.forEach(visit);
    return lists;
}

test("buildTree lists groups by name A to Z, by default, Z to A, or by their latest activity, subgroups included", () => {
    /** @param {string} id @param {string | undefined} group @param {number} updated */
    const session = (id, group, updated) => Object.assign({ id, title: id, directory: "/", updated }, group ? { group } : {});
    const sessions = [
        session("a", "Beta", 10),
        session("b", "alpha/New", 30),
        session("c", "alpha/Old", 50),
        // Gamma and delta tie: they're in name order whichever way activity sorts.
        session("d", "Gamma", 20),
        session("e", "delta", 20),
        session("f", undefined, 99),
    ];
    const paths = ["Empty", "Zeta", "alpha/Empty sub"];
    /** @param {any} [sort] */
    const listed = (sort) => groupLists(groups.buildTree(paths, sessions, sort ? { sort } : {}));
    const byName = { "": ["alpha", "Beta", "delta", "Empty", "Gamma", "Zeta"], alpha: ["Empty sub", "New", "Old"] };
    assert.deepEqual(listed(), byName);
    assert.deepEqual(listed("name-az"), byName);
    assert.deepEqual(listed("name-za"), { "": ["Zeta", "Gamma", "Empty", "delta", "Beta", "alpha"], alpha: ["Old", "New", "Empty sub"] });
    // A group's activity is its newest session's, its subgroups' too. Groups with no session come last, in name order.
    assert.deepEqual(listed("recent"), { "": ["alpha", "delta", "Gamma", "Beta", "Empty", "Zeta"], alpha: ["Old", "New", "Empty sub"] });
    assert.deepEqual(listed("oldest"), { "": ["Beta", "delta", "Gamma", "alpha", "Empty", "Zeta"], alpha: ["New", "Old", "Empty sub"] });
    const tree = groups.buildTree(paths, sessions, { sort: "recent" });
    assert.deepEqual(
        tree.roots.map((node) => [node.name, node.latest]),
        [["alpha", 50], ["delta", 20], ["Gamma", 20], ["Beta", 10], ["Empty", 0], ["Zeta", 0]],
    );
    assert.deepEqual(
        tree.ungrouped.map((entry) => entry.id),
        ["f"],
        "Ungrouped isn't a group: it keeps its sessions apart",
    );
    // Only the sessions given count: without alpha's, it holds none.
    const without = sessions.filter((entry) => !entry.group || !entry.group.startsWith("alpha/"));
    assert.deepEqual(groupLists(groups.buildTree(paths, without, { sort: "recent" }))[""], ["delta", "Gamma", "Beta", "alpha", "Empty", "Zeta"]);
});

test("buildTree counts a group where something goes on as the most recent, through its subgroups too", () => {
    const sessions = [
        { id: "old", title: "Old", directory: "/", updated: 1, group: "Quiet/Running" },
        { id: "new", title: "New", directory: "/", updated: 100, group: "Busy" },
        { id: "mid", title: "Mid", directory: "/", updated: 50, group: "Middle" },
    ];
    /** @param {any} sort @param {(entry: any) => boolean} [active] */
    const listed = (sort, active) => groupLists(groups.buildTree(["Empty"], sessions, active ? { sort, active } : { sort }))[""];
    assert.deepEqual(listed("recent"), ["Busy", "Middle", "Quiet", "Empty"]);
    const running = (/** @type {any} */ entry) => entry.id === "old";
    // Running, Quiet goes above groups with newer activity under Recent activity, and below them under Oldest activity,
    // above the empty ones still.
    assert.deepEqual(listed("recent", running), ["Quiet", "Busy", "Middle", "Empty"]);
    assert.deepEqual(listed("oldest", running), ["Middle", "Busy", "Quiet", "Empty"]);
    // Several groups that go on are ordered among themselves by their activity.
    const two = (/** @type {any} */ entry) => entry.id === "old" || entry.id === "mid";
    assert.deepEqual(listed("recent", two), ["Middle", "Quiet", "Busy", "Empty"]);
    assert.deepEqual(listed("oldest", two), ["Busy", "Quiet", "Middle", "Empty"]);
    // By name, it makes no difference.
    assert.deepEqual(listed("name-az", running), ["Busy", "Empty", "Middle", "Quiet"]);
});

test("buildTree lists pinned groups first in each list, whatever the sort, and orders them among themselves by it", () => {
    const sessions = [
        { id: "a", title: "A", directory: "/", updated: 100, group: "Busy" },
        { id: "b", title: "B", directory: "/", updated: 50, group: "Middle" },
        { id: "c", title: "C", directory: "/", updated: 1, group: "Quiet/Running" },
        { id: "d", title: "D", directory: "/", updated: 30, group: "Quiet/Still" },
    ];
    const pins = new Set(["Middle", "Empty", "Quiet/Still"]);
    /** @param {any} sort */
    const listed = (sort) => groupLists(groups.buildTree(["Empty", "Zeta"], sessions, { sort, pinned: (path) => pins.has(path) }));
    assert.deepEqual(listed("name-az"), { "": ["Empty", "Middle", "Busy", "Quiet", "Zeta"], Quiet: ["Still", "Running"] });
    assert.deepEqual(listed("name-za"), { "": ["Middle", "Empty", "Zeta", "Quiet", "Busy"], Quiet: ["Still", "Running"] });
    // By activity, a pinned group with no session is last among the pinned ones, and still above the others.
    assert.deepEqual(listed("recent"), { "": ["Middle", "Empty", "Busy", "Quiet", "Zeta"], Quiet: ["Still", "Running"] });
    assert.deepEqual(listed("oldest"), { "": ["Middle", "Empty", "Quiet", "Busy", "Zeta"], Quiet: ["Still", "Running"] });
    // A pinned subgroup goes first in its group only: its parent stays where its own pin and the sort put it.
    const tree = groups.buildTree(["Empty", "Zeta"], sessions, { pinned: (path) => pins.has(path) });
    /** @param {any[]} nodes @returns {[string, boolean][]} */
    const flags = (nodes) => nodes.flatMap((node) => [[node.path, node.pinned], ...flags(node.groups)]);
    assert.deepEqual(flags(tree.roots), [
        ["Empty", true],
        ["Middle", true],
        ["Busy", false],
        ["Quiet", false],
        ["Quiet/Still", true],
        ["Quiet/Running", false],
        ["Zeta", false],
    ]);
    // Without pins, nothing is pinned.
    assert.ok(groups.buildTree(["Empty"], sessions).roots.every((node) => node.pinned === false));
});

test("buildTree lists groups in a manual order as arranged, new ones at the top or the bottom in name order, pinned ones first", () => {
    const sessions = [
        { id: "a", title: "A", directory: "/", updated: 100, group: "Busy" },
        { id: "b", title: "B", directory: "/", updated: 50, group: "Quiet/Running" },
    ];
    const paths = ["Empty", "Zeta", "New", "Fresh", "Quiet/Still"];
    // Each list keeps its own order: only siblings' places among each other count, wherever they are in it.
    const arranged = ["Quiet/Still", "Zeta", "Busy", "Quiet/Running", "Quiet", "Empty"];
    /** @param {any} sort @param {Set<string>} [pins] */
    const listed = (sort, pins) =>
        groupLists(groups.buildTree(paths, sessions, { sort, arranged, pinned: (path) => !!pins && pins.has(path) }));
    assert.deepEqual(listed("manual-top"), { "": ["Fresh", "New", "Zeta", "Busy", "Quiet", "Empty"], Quiet: ["Still", "Running"] });
    assert.deepEqual(listed("manual-bottom"), { "": ["Zeta", "Busy", "Quiet", "Empty", "Fresh", "New"], Quiet: ["Still", "Running"] });
    // Pinned ones first, each part in its order.
    assert.deepEqual(listed("manual-top", new Set(["Empty", "Busy", "Quiet/Running"])), {
        "": ["Busy", "Empty", "Fresh", "New", "Zeta", "Quiet"],
        Quiet: ["Running", "Still"],
    });
    // Without an order, every group is new: in name order.
    assert.deepEqual(groupLists(groups.buildTree(paths, sessions, { sort: "manual-bottom" }))[""], ["Busy", "Empty", "Fresh", "New", "Quiet", "Zeta"]);
    assert.ok(groups.isManual("manual-top") && groups.isManual("manual-bottom") && !groups.isManual("recent"));
    // Every group in the tree, each before its subgroups, as a manual order starts from what the list shows.
    assert.deepEqual(groups.flatPaths(groups.buildTree(paths, sessions, { sort: "recent" }).roots), [
        "Busy",
        "Quiet",
        "Quiet/Running",
        "Quiet/Still",
        "Empty",
        "Fresh",
        "New",
        "Zeta",
    ]);
});

test("a group dropped onto another goes above it, below it or in its place, and stays among the pinned ones or the others", () => {
    const pins = new Set(["P1", "P2"]);
    const pinned = (/** @type {string} */ path) => pins.has(path);
    const list = ["P1", "P2", "A", "B", "C"];
    assert.deepEqual(groups.moveGroup(list, "C", "A", "before", pinned), ["P1", "P2", "C", "A", "B"]);
    assert.deepEqual(groups.moveGroup(list, "A", "B", "after", pinned), ["P1", "P2", "B", "A", "C"]);
    // In its place: below it coming from above, above it coming from below.
    assert.deepEqual(groups.moveGroup(list, "A", "C", "inside", pinned), ["P1", "P2", "B", "C", "A"]);
    assert.deepEqual(groups.moveGroup(list, "C", "A", "inside", pinned), ["P1", "P2", "C", "A", "B"]);
    // Onto Ungrouped, it goes last.
    assert.deepEqual(groups.moveGroup(list, "A", undefined, "before", pinned), ["P1", "P2", "B", "C", "A"]);
    // Pinned ones move among themselves.
    assert.deepEqual(groups.moveGroup(list, "P2", "P1", "before", pinned), ["P2", "P1", "A", "B", "C"]);
    // Dropped among the pinned ones, a group that isn't goes first of the others; a pinned one dropped among the others
    // goes last of the pinned ones.
    assert.deepEqual(groups.moveGroup(list, "C", "P1", "before", pinned), ["P1", "P2", "C", "A", "B"]);
    assert.equal(groups.moveGroup(list, "P1", "C", "after", pinned)?.join(), ["P2", "P1", "A", "B", "C"].join());
    // Nothing moves: onto itself, next to where it is, or with a group that isn't in the list.
    assert.equal(groups.moveGroup(list, "A", "A", "before", pinned), undefined);
    assert.equal(groups.moveGroup(list, "A", "B", "before", pinned), undefined);
    assert.equal(groups.moveGroup(list, "B", "A", "after", pinned), undefined);
    assert.equal(groups.moveGroup(list, "A", "Elsewhere", "before", pinned), undefined);
    assert.equal(groups.moveGroup(list, "P2", "A", "before", pinned), undefined);
    // The list goes back into the order, at its end: the other lists' places don't change.
    assert.deepEqual(groups.withSiblings(["X/1", "B", "X/2", "A"], undefined, ["A", "B"]), ["X/1", "X/2", "A", "B"]);
    assert.deepEqual(groups.withSiblings(["X/1", "B", "X/2", "A"], "X", ["X/2", "X/1"]), ["B", "A", "X/2", "X/1"]);
});

test("a group pinned in a manual order goes last among the pinned ones, and unpinned first among the others", () => {
    const pins = new Set(["P1", "P2"]);
    const pinned = (/** @type {string} */ path) => pins.has(path);
    assert.deepEqual(groups.pinMove(["P1", "P2", "A", "B", "C"], "C", pinned), ["P1", "P2", "C", "A", "B"]);
    assert.deepEqual(groups.pinMove(["P1", "P2", "A", "B", "C"], "P1", pinned), ["P2", "P1", "A", "B", "C"]);
    assert.deepEqual(groups.pinMove(["P1", "P2", "A", "B", "C"], "P2", pinned), ["P1", "P2", "A", "B", "C"]);
    // With nothing else pinned, it stays first.
    assert.deepEqual(groups.pinMove(["A", "B", "C"], "B", () => false), ["B", "A", "C"]);
    // In order, by its path's name, among the arranged and new ones, as the list shows them.
    assert.deepEqual(groups.arrangeList(["C", "B", "A", "P2"], ["P2", "C", "A"], "manual-bottom", pinned), ["P2", "C", "A", "B"]);
    assert.deepEqual(groups.arrangeList(["C", "B", "A", "P2"], ["P2", "C", "A"], "manual-top", pinned), ["P2", "B", "C", "A"]);
});

test("restoreChanges brings back the group and its archived parents, but not their other subgroups", () => {
    const changes = groups.restoreChanges(new Set(["Work"]), ["Work/A", "Work/B", "Home"], "Work/A");
    assert.deepEqual(changes, { archive: ["Work/B"], restore: ["Work"] });
});

test("resolveFolder takes the nearest default folder up the groups, else home", () => {
    const defaults = new Map([["Work", "/work"]]);
    assert.deepEqual(groups.resolveFolder(defaults, "Work/Client", "/home"), { directory: "/work", from: "Work" });
    assert.deepEqual(groups.resolveFolder(defaults, "Home", "/home"), { directory: "/home" });
});

test("folders show the home folder as ~, and ~ expands to it", () => {
    assert.equal(groups.shortFolder("/Users/alex/code", "/Users/alex"), "~/code");
    assert.equal(groups.shortFolder("/Users/alexa", "/Users/alex"), "/Users/alexa");
    assert.equal(groups.expandHome("~/code", "/Users/alex"), "/Users/alex/code");
});
