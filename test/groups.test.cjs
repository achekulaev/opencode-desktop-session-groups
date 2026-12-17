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
