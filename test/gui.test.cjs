const test = require("node:test");
const assert = require("node:assert/strict");
const { load, find, texts, flush, signal } = require("./host.cjs");
const { scenes, sceneProblems } = require("../gui/scenes.js");

/** The texts of each row, joined. @param {any[]} rows */
const lines = (rows) => rows.map((row) => texts(row).join(" "));

test("every demo scene names sessions and groups that exist", () => {
    assert.deepEqual(scenes.flatMap(sceneProblems), []);
});

test("every demo scene draws every row", async () => {
    for (const scene of scenes) {
        const host = load({ demo: scene.id });
        await flush();
        const { rows } = host.section();
        assert.ok(rows.length > 0, `${scene.id} shows rows`);
    }
});

test("the overview scene shows groups, collapsed groups and the current session", async () => {
    const host = load({ demo: "overview" });
    await flush();
    const { rows, list } = host.section();
    const shown = lines(rows);
    assert.ok(shown.some((line) => line.startsWith("Acme Store")));
    assert.ok(shown.some((line) => line.startsWith("Checkout")));
    assert.ok(shown.some((line) => line.startsWith("Fix rounding in invoice totals")));
    // Its subagents show, since the scene expands it.
    assert.ok(shown.some((line) => line.startsWith("Run the checkout tests")));
    // Collapsed groups hide their sessions; the archived ones are hidden too.
    assert.ok(shown.some((line) => line.startsWith("Mobile app")));
    assert.ok(!shown.some((line) => line.startsWith("Push notification opt-in screen")));
    assert.ok(!shown.some((line) => line.startsWith("Coupon codes apply twice")));
    // An open group's folder is open. The list's rows find the plugin's own icon only by its name with the plugin's id.
    /** @param {string} name */
    const folder = (name) => find(rows[shown.findIndex((line) => line.startsWith(name))], (item) => item.type === "icon").content;
    assert.equal(folder("Checkout"), "session-groups:folder-open");
    assert.equal(folder("Mobile app"), "folder");
    // The current session's row scrolls into view, and it's drawn as selected.
    const current = shown.findIndex((line) => line.startsWith("Weekly dependency updates"));
    assert.equal(list.props.scrollToIndex, current);
    assert.equal(find(rows[current], (item) => item.type === "frame").props.fill, "surface-press");
});

test("search finds sessions, groups and subagents", async () => {
    const host = load({ demo: "search" });
    await flush();
    const shown = lines(host.section().rows);
    assert.ok(shown.some((line) => line.startsWith("Run the checkout tests")));
    assert.ok(shown.some((line) => line.startsWith("Add tests for the cart screen")));
    assert.ok(!shown.some((line) => line.startsWith("Triage new issues")));
});

test("the search field draws again as it's focused and typed in", async () => {
    const host = load({ demo: "overview" });
    await flush();
    const field = () => find(host.section().root, (item) => item.type === "field");
    const before = host.section();
    const editor = field().props.editor;
    // The app shows the field's focus and text only in a field drawn again, as the editor's version changes.
    editor.Focus();
    const focused = host.section();
    assert.notEqual(find(focused.root, (item) => item.type === "field"), find(before.root, (item) => item.type === "field"));
    assert.equal(focused.list, before.list, "the list isn't built again for it");
    editor.SetText("webhooks");
    const shown = lines(host.section().rows);
    assert.ok(shown.some((line) => line.startsWith("Retry failed payment webhooks")));
    assert.ok(!shown.some((line) => line.startsWith("Weekly dependency updates")));
    assert.equal(field().props.clearable, true);
});

test("server sections say when a server isn't connected or has no plugin", async () => {
    const host = load({ demo: "server-states" });
    await flush();
    const shown = lines(host.section().rows);
    assert.ok(shown.some((line) => line.includes("Not connected")));
    assert.ok(shown.some((line) => line.includes("The plugin isn’t installed on this server")));
});

test("a hovered row shows its menu button, and the menu runs what's picked", async () => {
    /** @type {any} */
    let opened;
    const host = load({
        demo: "overview",
        services: {
            Menu: {
                OpenAsync: async (/** @type {any} */ spec) => {
                    opened = spec;
                    return spec.items.find((/** @type {any} */ item) => item.title === "Mark as unread").id;
                },
            },
        },
    });
    await flush();
    let { rows } = host.section();
    const at = lines(rows).findIndex((line) => line.startsWith("Retry failed payment webhooks"));
    find(rows[at], (item) => item.type === "frame").props.onHover({ entered: true });
    rows = host.section().rows;
    const button = find(rows[at], (item) => item.type === "iconButton");
    assert.equal(button.props.icon, "outline-dots");
    await button.props.onPress();
    await flush();
    assert.equal(opened.anchorKey, button.props.key);
    // Marked unread, its title turns dark and bold.
    const title = find({ children: host.section().rows }, (item) => item.type === "text" && item.content === "Retry failed payment webhooks");
    assert.equal(title.props.color, "text-chrome");
    assert.equal(title.props.weight, "semibold");
});

test("unread and waiting titles are bold, others aren't", async () => {
    const host = load({ demo: "overview" });
    await flush();
    const rows = { children: host.section().rows };
    /** @param {string} title */
    const weightOf = (title) => find(rows, (item) => item.type === "text" && item.content === title).props.weight;
    assert.equal(weightOf("Add Apple Pay to checkout"), "semibold", "unread");
    assert.equal(weightOf("Move CI to GitHub Actions"), "semibold", "unread, failed");
    assert.equal(weightOf("Pick a feature flag service"), "semibold", "waiting for an answer");
    assert.equal(weightOf("Retry failed payment webhooks"), "regular", "read");
});

/** A server's answer. @param {any} json */
const ok = (json) => ({ ok: true, status: 200, json, text: JSON.stringify(json) });

/** @param {Record<string, any>} [extra] More sessions, by id. */
function liveServer(extra = {}) {
    const now = Date.now();
    /** @type {Record<string, any>} */
    const sessions = Object.assign({
        ses_1: {
            id: "ses_1",
            title: "Fix the login bug",
            time: { created: now - 9000, busy: now - 8000, idle: now - 7000, viewed: now - 7000 },
            metadata: { "session-groups": { group: "Work" } },
            location: { directory: "/Users/me/work" },
            tokens: { input: 10, output: 10 },
        },
        ses_2: {
            id: "ses_2",
            title: "Explore the code",
            time: { created: now - 5000, busy: now - 4000, idle: now - 3000 },
            location: { directory: "/Users/me" },
            tokens: { input: 10, output: 10 },
        },
    }, extra);
    /** @type {{ method: string, path: string, body: any }[]} */
    const requests = [];
    /** @type {Record<string, ReturnType<typeof signal>>} */
    const events = {};
    const Server = {
        EncodeUri: encodeURIComponent,
        OnEvent: (/** @type {string} */ prefix) => (events[prefix] = events[prefix] || signal()),
        RequestAsync: async (/** @type {string} */ method, /** @type {string} */ path, /** @type {any} */ body) => {
            requests.push({ method, path, body });
            if (path.startsWith("/api/session?parentID=null")) return ok({ data: Object.values(sessions), cursor: {} });
            if (path.startsWith("/api/session?")) return ok({ data: [], cursor: {} });
            if (path === "/api/session/active") return ok({ data: {} });
            const id = /^\/api\/session\/([^/?]+)/.exec(path);
            if (id && method === "GET" && !path.includes("/form")) return ok({ data: sessions[id[1]] });
            if (path.includes("/form")) return ok({ data: [] });
            if (method === "PATCH") {
                if (body.metadata && id) sessions[id[1]].metadata = body.metadata;
                return { ok: true, status: 204, text: "" };
            }
            return { ok: false, status: 404, text: "Not found" };
        },
        RpcAsync: async (/** @type {string} */ _id, /** @type {string} */ method) =>
            method === "list"
                ? ok({ output: { groups: [{ path: "Work", directory: "/Users/me/work" }, { path: "Empty" }], home: "/Users/me" } })
                : ok({ output: {} }),
    };
    const Servers = {
        List: () => [{ key: "local", name: "This Mac", state: "ready", isLocal: true, current: true }],
        Changed: signal(),
        Current: () => "local",
    };
    return { services: { Server, Servers }, requests, events };
}

test("the live sidebar loads sessions and groups, follows events and moves dropped sessions", async () => {
    const server = liveServer();
    const host = load({ services: server.services });
    await flush();
    let shown = lines(host.section().rows);
    assert.deepEqual(
        shown.map((line) => line.split(" ")[0]),
        ["Empty", "Work", "Fix", "Ungrouped", "Explore"],
    );
    // A run starting shows the session's spinner.
    server.events["session."].Fire({ type: "session.execution.started", data: { sessionID: "ses_2" }, serverId: "local" });
    let { rows } = host.section();
    const explore = shown.findIndex((line) => line.startsWith("Explore"));
    assert.ok(find(rows[explore], (item) => item.type === "loader"));
    // Its title stays dark with a lighter band sweeping across it, in a box that clips it short of the time.
    const title = find(rows[explore], (item) => item.type === "box" && item.props.clip && item.props.grow === 1);
    assert.ok(title, "the title sits in a clipping box");
    assert.deepEqual([title.props.shrink, title.props.minW], [true, 0]);
    assert.equal(title.children[0].props.color, "text-chrome");
    const tones = title.children.slice(1).map((layer) => layer.children[0].children[0].props.color);
    assert.deepEqual(tones, ["text-faint", "text-weaker"]);
    for (const layer of title.children.slice(1)) {
        // A slide moves a box by multiples of its width: the band and the copy inside it move the same distance.
        const [band, copy] = [layer, layer.children[0]].map((box) => Number(box.props.loop.split(":")[2]) * box.props.w);
        assert.equal(band, -copy);
    }
    // Dropping it on Empty moves it there.
    const empty = find(rows[0], (item) => item.type === "dropZone");
    empty.props.onDrop({ data: "ses_2", placement: "inside" });
    await flush();
    const patch = server.requests.find((request) => request.method === "PATCH");
    assert.deepEqual(patch && patch.body, { metadata: { "session-groups": { group: "Empty" } } });
    shown = lines(host.section().rows);
    assert.ok(shown[1].startsWith("Explore"));
});

test("the session header shows the session's group", async () => {
    const server = liveServer();
    const host = load({
        services: Object.assign(server.services, {
            Sessions: {
                Routed: () => ({ id: "ses_1", serverId: "local" }),
                RoutedChanged: signal(),
                Get: () => ({ id: "ses_1", serverId: "local" }),
            },
        }),
    });
    await flush();
    const slot = host.slots.find((item) => item.at === "session.header");
    const button = slot.render(host.view, { sessionId: "ses_1" });
    assert.equal(button.type, "button");
    assert.equal(button.props.text, "Work");
    const remove = host.commands.find((command) => command.id === "remove");
    assert.equal(remove.enabled(), true);
});

test("the session opened last is drawn as selected", async () => {
    const server = liveServer();
    /** @type {any} */
    let routed = { id: "ses_1", serverId: "local", directory: "/Users/me/work", title: "Fix the login bug" };
    const RoutedChanged = signal();
    const host = load({
        services: Object.assign(server.services, {
            Sessions: { Routed: () => routed, RoutedChanged, Get: () => routed },
        }),
    });
    await flush();
    /** @param {string} title */
    const fill = (title) => {
        const { rows } = host.section();
        return find(rows[lines(rows).findIndex((line) => line.startsWith(title))], (item) => item.type === "frame").props.fill;
    };
    assert.equal(fill("Fix the login bug"), "surface-press");
    // Desktop 2.6.4 passes the signal a session without its serverId: the sidebar reads Routed() instead.
    routed = { id: "ses_2", serverId: "local", directory: "/Users/me", title: "Explore the code" };
    RoutedChanged.Fire({ id: "ses_2", directory: "/Users/me", title: "Explore the code", busy: false, cost: 0, status: "idle", version: 1 });
    assert.equal(fill("Explore the code"), "surface-press");
    assert.equal(fill("Fix the login bug"), undefined);
});

test("a title takes its time's colour, but stays dark while it's selected", async () => {
    /** @param {string} demo */
    const colors = async (demo) => {
        const host = load({ demo });
        await flush();
        const rows = { children: host.section().rows };
        return (/** @type {string} */ title) => find(rows, (item) => item.type === "text" && item.content === title).props.color;
    };
    let colorOf = await colors("subagents");
    assert.equal(colorOf("Weekly dependency updates"), "text-chrome");
    assert.equal(colorOf("Retry failed payment webhooks"), "text-muted");
    assert.equal(colorOf("Find where totals are rounded"), "text-chrome", "a subagent's too");
    colorOf = await colors("questions");
    assert.equal(colorOf("Docs: plugin API examples"), "text-faint");
    // The current session last did something 4 hours ago.
    assert.equal(colorOf("Review PR: parser test coverage"), "text-chrome");
});

test("a group shows how many sessions it holds, subgroups included", async () => {
    const now = Date.now();
    const server = liveServer({
        ses_3: {
            id: "ses_3",
            title: "Draft the client report",
            time: { created: now - 9000, busy: now - 8000, idle: now - 7000, viewed: now - 7000 },
            metadata: { "session-groups": { group: "Work/Client" } },
            location: { directory: "/Users/me/work" },
            tokens: { input: 10, output: 10 },
        },
    });
    const host = load({ services: server.services });
    await flush();
    /** @param {string} title */
    const count = (title) => {
        const { rows } = host.section();
        const row = rows[lines(rows).findIndex((line) => line.startsWith(title))];
        const badge = find(row, (item) => item.type === "text" && /^\d+$/.test(String(item.content)));
        return badge && badge.content;
    };
    assert.equal(count("Work"), "2");
    assert.equal(count("Client"), "1");
    assert.equal(count("Ungrouped"), "1");
    assert.equal(count("Empty"), undefined, "an empty group shows no count");
});

test("a group shows a spinner while a session inside it runs, subgroups included, only while it's collapsed", async () => {
    const now = Date.now();
    const server = liveServer({
        ses_3: {
            id: "ses_3",
            title: "Draft the client report",
            time: { created: now - 9000, busy: now - 8000, idle: now - 7000, viewed: now - 7000 },
            metadata: { "session-groups": { group: "Work/Client" } },
            location: { directory: "/Users/me/work" },
            tokens: { input: 10, output: 10 },
        },
    });
    const host = load({ services: server.services });
    await flush();
    server.events["session."].Fire({ type: "session.execution.started", data: { sessionID: "ses_3" }, serverId: "local" });
    /** @param {string} title */
    const spins = (title) => {
        const { rows } = host.section();
        return !!find(rows[lines(rows).findIndex((line) => line.startsWith(title))], (item) => item.type === "loader");
    };
    assert.ok(spins("Draft the client report"), "the session shows its spinner");
    assert.ok(!spins("Work"), "open, Work leaves the spinner to its rows");
    assert.ok(!spins("Client"), "open, Client leaves the spinner to its rows");
    pressRow(host, "Client");
    assert.ok(spins("Client"), "collapsed, Client shows its session's spinner");
    pressRow(host, "Work");
    assert.ok(spins("Work"), "collapsed, Work shows its subgroup's spinner");
});

/** How tall the rows are, as the list lays them out: each holds the space above it. @param {any[]} rows */
const rowsHeight = (rows) => rows.reduce((sum, row) => sum + row.props.h, 0);

/** Drags the line under the list to make the list `height` tall. @param {any} host @param {number} height */
function dragLine(host, height) {
    const { root, list } = host.section();
    const grip = find(root, (item) => item.props && item.props.key === "sg-grip");
    grip.props.onDrag({ phase: "down" });
    grip.props.onDrag({ phase: "move", dy: height - list.props.h });
    grip.props.onDrag({ phase: "up" });
}

/** Presses the row that starts with `title`. @param {any} host @param {string} title */
function pressRow(host, title) {
    const { rows } = host.section();
    const at = lines(rows).findIndex((line) => line.startsWith(title));
    find(rows[at], (item) => item.type === "frame").props.onPress();
}

test("the line under the list stays where it was dragged, and only rows that outgrow it push it down", async () => {
    const host = load({ demo: "overview" });
    await flush();
    const fits = rowsHeight(host.section().rows);
    // Room to spare: collapsing and expanding a group leaves the line where it is.
    dragLine(host, fits + 100);
    assert.equal(host.section().list.props.h, fits + 100);
    pressRow(host, "Checkout");
    assert.ok(rowsHeight(host.section().rows) < fits);
    assert.equal(host.section().list.props.h, fits + 100);
    pressRow(host, "Checkout");
    assert.equal(host.section().list.props.h, fits + 100);
    // No room to spare: expanding a group pushes the line down, and collapsing it brings the line back.
    dragLine(host, fits);
    pressRow(host, "Mobile app");
    const grown = rowsHeight(host.section().rows);
    assert.ok(grown > fits);
    assert.equal(host.section().list.props.h, grown);
    pressRow(host, "Mobile app");
    assert.equal(host.section().list.props.h, fits);
    // Dragged shorter than its rows, the list scrolls, and expanding a group doesn't move the line.
    dragLine(host, 200);
    pressRow(host, "Mobile app");
    assert.equal(host.section().list.props.h, 200);
});
