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

test("a hovered session is dragged by its handle beside the menu button, which stays while it's dragged", async () => {
    const host = load({ demo: "overview" });
    await flush();
    const title = "Retry failed payment webhooks";
    const row = () => {
        const { rows } = host.section();
        return rows[lines(rows).findIndex((line) => line.startsWith(title))];
    };
    /** @param {boolean} entered */
    const hover = (entered) => find(row(), (item) => item.type === "frame").props.onHover({ entered });
    const handle = () => find(row(), (item) => item.type === "dragItem");
    assert.ok(!handle(), "at rest the row shows its time, and no handle");
    assert.ok(!find(row(), (item) => item.type === "dropZone"), "only groups take drops");
    hover(true);
    const hot = handle();
    assert.equal(hot.props.label, title);
    assert.equal(find(hot, (item) => item.type === "icon").content, "session-groups:drag-handle");
    // The app starts no drag from a drag item with anything pressable in it, and a drag item passes no click through,
    // so the handle holds nothing pressable and isn't around the row.
    assert.ok(!find(hot, (item) => item.props && item.props.onPress), "nothing in the handle takes presses");
    assert.ok(!find(hot, (item) => item.type === "frame"), "the row isn't in the handle");
    // Once a drag starts, the row stays as hovered when the pointer leaves it, so the handle under the drag stays.
    hot.props.onDragStart({ data: hot.props.data, group: hot.props.group });
    hover(false);
    assert.ok(handle());
    handle().props.onDragEnd({ data: hot.props.data, group: hot.props.group, cancelled: true });
    assert.ok(!handle());
});

test("a hovered group shows its menu button in place of its count, as a session does in place of its time", async () => {
    const host = load({ demo: "overview" });
    await flush();
    /** The row that starts with `title`, hovered or not. @param {string} title @param {boolean} hot */
    const rowOf = (title, hot) => {
        let { rows } = host.section();
        const at = lines(rows).findIndex((line) => line.startsWith(title));
        find(rows[at], (item) => item.type === "frame").props.onHover({ entered: hot });
        rows = host.section().rows;
        return rows[at];
    };
    const idle = rowOf("Checkout", false);
    assert.ok(texts(idle).some((text) => /^\d+$/.test(text)), "the count shows");
    assert.ok(!find(idle, (item) => item.type === "iconButton"));
    const hot = rowOf("Checkout", true);
    assert.equal(find(hot, (item) => item.type === "iconButton").props.icon, "outline-dots");
    assert.deepEqual(texts(hot), ["Checkout"], "the count gives way to the menu button");
    // In the Archive view an active group that only holds archived sessions has no menu, so it keeps its count.
    rowOf("Checkout", false);
    archiveButton(host).props.onPress();
    const container = rowOf("Acme Store", true);
    assert.ok(!find(container, (item) => item.type === "iconButton"));
    assert.ok(texts(container).some((text) => /^\d+$/.test(text)));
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

/**
 * The plugin as the stand-in server installed it. `latest` is the newest version npm has; updating installs it.
 * @typedef {{ target?: string, version?: string, latest?: string, local?: boolean, fail?: string }} PluginInstall
 */

/** @param {Record<string, any>} [extra] More sessions, by id. @param {{ plugin?: PluginInstall }} [options] */
function liveServer(extra = {}, options = {}) {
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
    /** Background jobs running on the server. @type {any[]} */
    const jobs = [];
    /** Sessions running on the server, as `GET /api/session/active` says. @type {Record<string, any>} */
    const active = {};
    /** Permission prompts waiting for an answer, by session. @type {Record<string, any[]>} */
    const permissions = {};
    /** @type {Record<string, ReturnType<typeof signal>>} */
    const events = {};
    const plugin = options.plugin;
    /** The plugin's entry in the server's list; `checked` once the server asked npm. @param {boolean} checked */
    const pluginEntry = (checked) => {
        if (!plugin) return [];
        if (plugin.local) return [{ id: "session-groups", source: { type: "local", path: "/Users/me/plugins/session-groups" }, features: {}, state: { status: "active" } }];
        const outdated = checked && plugin.latest !== undefined && plugin.latest !== plugin.version;
        const source = Object.assign({ type: "package", target: plugin.target, version: plugin.version }, outdated ? { outdated: true } : {});
        return [{ id: "session-groups", source, features: { server: true, gui: true }, state: { status: "active" } }];
    };
    const Server = {
        EncodeUri: encodeURIComponent,
        OnEvent: (/** @type {string} */ prefix) => (events[prefix] = events[prefix] || signal()),
        RequestAsync: async (/** @type {string} */ method, /** @type {string} */ path, /** @type {any} */ body) => {
            requests.push({ method, path, body });
            if (path === "/api/plugin" && plugin) return ok({ data: pluginEntry(false) });
            if (path === "/api/plugin/check" && plugin) return ok({ data: pluginEntry(true) });
            if (path === "/api/plugin/update" && plugin) {
                if (plugin.fail) return { ok: false, status: 500, json: { message: plugin.fail }, text: plugin.fail };
                plugin.version = plugin.latest;
                return { ok: true, status: 204, text: "" };
            }
            if (path === "/api/experimental/job?status=running") return ok({ data: jobs });
            const owner = /^\/api\/experimental\/job\?sessionID=([^&]+)&descendants=true&status=running$/.exec(path);
            if (owner) {
                const root = decodeURIComponent(owner[1]);
                /** @param {string | undefined} id */
                const under = (id) => {
                    for (let depth = 0; id && depth < 20; depth++, id = sessions[id] && sessions[id].parentID) if (id === root) return true;
                    return false;
                };
                return ok({ data: jobs.filter((job) => job.status === "running" && under(job.sessionID)) });
            }
            if (method === "POST" && /^\/api\/experimental\/job\/[^/]+\/cancel(\?quiet=true)?$/.test(path)) return { ok: true, status: 204, text: "" };
            if (method === "POST" && /^\/api\/session\/[^/]+\/interrupt$/.test(path)) return ok({ interrupted: false });
            const parent = /^\/api\/session\?parentID=([^&]+)/.exec(path);
            if (parent) {
                const id = decodeURIComponent(parent[1]);
                return ok({ data: Object.values(sessions).filter((item) => (item.parentID || "null") === id), cursor: {} });
            }
            if (path.startsWith("/api/session?")) return ok({ data: [], cursor: {} });
            if (path === "/api/session/active") return ok({ data: active });
            const asked = /^\/api\/session\/([^/?]+)\/permission$/.exec(path);
            if (asked && method === "GET") return ok({ data: permissions[asked[1]] || [] });
            if (/^\/api\/session\/[^/]+\/message\?/.test(path)) return ok({ data: [], cursor: {} });
            if (method === "DELETE" && /^\/api\/session\/[^/]+$/.test(path)) return { ok: true, status: 204, text: "" };
            const id = /^\/api\/session\/([^/?]+)/.exec(path);
            if (id && method === "GET" && !path.includes("/form")) return ok({ data: sessions[id[1]] });
            if (path.includes("/form")) return ok({ data: [] });
            if (method === "PATCH") {
                if (body.metadata && id) sessions[id[1]].metadata = body.metadata;
                // As OpenCode's server does, archiving sets the time and says so in an event.
                if (body.archived !== undefined && id) {
                    const sessionID = id[1];
                    sessions[sessionID].time = Object.assign({}, sessions[sessionID].time, { archived: body.archived ? Date.now() : undefined });
                    const type = body.archived ? "session.archived" : "session.unarchived";
                    Promise.resolve().then(() => events["session."].Fire({ type, data: { sessionID }, serverId: "local" }));
                }
                return { ok: true, status: 204, text: "" };
            }
            return { ok: false, status: 404, text: "Not found" };
        },
        RpcAsync: async (/** @type {string} */ _id, /** @type {string} */ method) =>
            method === "list"
                ? ok({ output: { groups: [{ path: "Work", directory: "/Users/me/work" }, { path: "Empty" }], home: "/Users/me" } })
                : method === "latest"
                  ? ok({ output: plugin && plugin.latest ? { version: plugin.latest } : {} })
                  : ok({ output: {} }),
    };
    const Servers = {
        List: () => [{ key: "local", name: "This Mac", state: "ready", isLocal: true, current: true }],
        Changed: signal(),
        Current: () => "local",
    };
    return { services: { Server, Servers }, requests, events, jobs, sessions, active, permissions };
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
    // Dragged by its handle onto Empty, it moves there.
    find(rows[explore], (item) => item.type === "frame").props.onHover({ entered: true });
    const handle = find(host.section().rows[explore], (item) => item.type === "dragItem");
    assert.equal(handle.props.data, "ses_2");
    handle.props.onDragStart({ data: "ses_2", group: handle.props.group });
    find(host.section().rows[explore], (item) => item.type === "frame").props.onHover({ entered: false });
    const empty = find(rows[0], (item) => item.type === "dropZone");
    assert.equal(empty.props.group, handle.props.group);
    empty.props.onDrop({ data: "ses_2", placement: "inside" });
    await flush();
    const patch = server.requests.find((request) => request.method === "PATCH");
    assert.deepEqual(patch && patch.body, { metadata: { "session-groups": { group: "Empty" } } });
    shown = lines(host.section().rows);
    assert.ok(shown[1].startsWith("Explore"));
    // The drop lets go of the dragged row, as its drag's end may not come once the row has moved: in its new place it
    // isn't hovered.
    assert.ok(!find(host.section().rows[1], (item) => item.type === "dragItem"));
});

test("a session's subagents are listed newest first, by when they last did something", async () => {
    const now = Date.now();
    /** @param {string} id @param {string} title @param {number} created @param {number} idle */
    const subagent = (id, title, created, idle) => ({
        id,
        parentID: "ses_2",
        title,
        time: { created: now - created, busy: now - created, idle: now - idle },
        location: { directory: "/Users/me" },
    });
    const server = liveServer({
        sub_1: subagent("sub_1", "Read the docs", 4900, 4800),
        // Started second, but continued last.
        sub_2: subagent("sub_2", "Check the fix", 4800, 1000),
        sub_3: subagent("sub_3", "Run the tests", 4700, 4600),
    });
    const host = load({ services: server.services });
    await flush();
    const at = lines(host.section().rows).findIndex((line) => line.startsWith("Explore"));
    find(host.section().rows[at], (item) => item.type === "frame").props.onHover({ entered: true });
    await flush();
    find(host.section().rows[at], (item) => item.props && item.props.label === "Show subagents").props.onPress();
    await flush();
    const shown = lines(host.section().rows).map((line) => line.split(" ").slice(0, 3).join(" "));
    assert.deepEqual(shown.slice(at + 1, at + 4), ["Check the fix", "Run the tests", "Read the docs"]);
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
    const move = host.commands.find((command) => command.id === "move");
    assert.equal(move.enabled(), true);
    assert.ok(!host.commands.some((command) => command.id === "remove" || command.id === "file-away"), "Move to group does what they did");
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

test("a session whose agent is done but whose background work still runs pulses its dot and sweeps its title", async () => {
    const server = liveServer();
    server.jobs.push({ id: "sh_1", sessionID: "ses_1", kind: "shell", status: "running", title: "gh run watch", time: { started: Date.now() } });
    const host = load({ services: server.services });
    await flush();
    /** @param {string} title */
    const rowOf = (title) => {
        const { rows } = host.section();
        return rows[lines(rows).findIndex((line) => line.startsWith(title))];
    };
    /** @param {any} row @param {string} kind */
    const looping = (row, kind) => find(row, (item) => item.props && typeof item.props.loop === "string" && item.props.loop.startsWith(`${kind}:`));
    /** @param {string} sessionID @param {string} id @param {string} status */
    const job = (sessionID, id, status) =>
        server.events["experimental.job."].Fire({ type: "experimental.job.updated", data: { info: { id, sessionID, kind: "shell", status } }, serverId: "local" });

    // Read, with its job from the server's list: its gray dot pulses and its title sweeps, but nothing spins.
    let row = rowOf("Fix the login bug");
    const pulse = looping(row, "blink");
    assert.equal(pulse.props.label, "Background work still running");
    assert.equal(pulse.children[0].props.fill, "text-faint");
    assert.ok(looping(row, "slide"), "its title sweeps");
    assert.ok(!find(row, (item) => item.type === "loader"));
    assert.ok(find(row, (item) => item.type === "frame").props.help.endsWith("Background work still running"));
    // Collapsed, its group's name sweeps, but its count stays: no spinner takes its place.
    pressRow(host, "Work");
    row = rowOf("Work");
    assert.ok(looping(row, "slide"));
    assert.ok(!find(row, (item) => item.type === "loader"));
    assert.ok(find(row, (item) => item.type === "text" && item.content === "1"));
    pressRow(host, "Work");
    // An unread session's dot pulses in the unread colour.
    job("ses_2", "sh_2", "running");
    assert.equal(looping(rowOf("Explore the code"), "blink").children[0].props.fill, "accent");
    // While its agent runs, it shows its spinner, as without background work.
    server.events["session."].Fire({ type: "session.execution.started", data: { sessionID: "ses_2" }, serverId: "local" });
    row = rowOf("Explore the code");
    assert.ok(find(row, (item) => item.type === "loader"));
    assert.ok(!looping(row, "blink"));
    // Once the work ends, the dot holds still and the title stops sweeping.
    job("ses_1", "sh_1", "completed");
    row = rowOf("Fix the login bug");
    assert.ok(!looping(row, "blink"));
    assert.ok(!looping(row, "slide"));
    // With reduced motion, the dot holds still, darker than an idle one.
    host.view.reducedMotion = true;
    job("ses_1", "sh_3", "running");
    const still = find(rowOf("Fix the login bug"), (item) => item.props && item.props.label === "Background work still running");
    assert.equal(still.props.loop, undefined);
    assert.equal(still.children[0].props.opacity, 1);
});

test("Sync animations in the ⋮ menu starts spinners, sweeps and pulses again together on their own beats", async (t) => {
    let clock = Date.now();
    t.mock.method(Date, "now", () => clock);
    const server = liveServer({
        ses_3: {
            id: "ses_3",
            title: "Draft the client report",
            time: { created: clock - 9000, busy: clock - 8000, idle: clock - 7000, viewed: clock - 7000 },
            metadata: { "session-groups": { group: "Work" } },
            location: { directory: "/Users/me/work" },
            tokens: { input: 10, output: 10 },
        },
    });
    server.jobs.push({ id: "sh_1", sessionID: "ses_1", kind: "shell", status: "running", title: "gh run watch", time: { started: clock } });
    const menu = menus();
    const host = load({ services: Object.assign({ Menu: menu.Menu }, server.services) });
    await flush();
    for (const id of ["ses_2", "ses_3"]) server.events["session."].Fire({ type: "session.execution.started", data: { sessionID: id }, serverId: "local" });
    /** Every node under `node` that `test` picks. @param {any} node @param {(node: any) => boolean} test @param {any[]} [out] */
    const every = (node, test, out = []) => {
        if (node && typeof node === "object") {
            if (test(node)) out.push(node);
            for (const child of node.children || []) every(child, test, out);
        }
        return out;
    };
    /** @param {any} node @param {string} kind */
    const loops = (node, kind) => every(node, (item) => item.props && typeof item.props.loop === "string" && item.props.loop.startsWith(`${kind}:`));
    /** Each running thing's key, by the title of its row, and each row's version. */
    const marks = () => {
        const { rows, list } = host.section();
        /** @param {string} title */
        const at = (title) => lines(rows).findIndex((line) => line.startsWith(title));
        /** @param {string} title */
        const row = (title) => rows[at(title)];
        return {
            spins: ["Explore the code", "Draft the client report"].map((title) => find(row(title), (item) => item.type === "loader").props.key),
            sweeps: ["Fix the login bug", "Explore the code"].map((title) => loops(row(title), "slide").map((item) => item.props.key).filter(Boolean).join(" ")),
            pulse: loops(row("Fix the login bug"), "blink")[0].props.key,
            version: (/** @type {string} */ title) => list.props.rowVersions[at(title)],
        };
    };
    /** Opens the ⋮ menu, picking `title`, and gives its items. @param {string} [title] */
    const open = async (title) => {
        menu.pick.title = title;
        await moreButton(host).props.onPress();
        await flush();
        return menu.opened().items;
    };
    // Off at first: nothing is keyed by a beat, so each animation runs from when it showed, as the app runs it.
    let off = marks();
    assert.deepEqual([off.spins, off.sweeps, off.pulse], [[undefined, undefined], ["", ""], undefined]);
    let items = await open();
    /** @param {any[]} list */
    const syncItem = (list) => list.find((item) => item.title === "Sync animations");
    const sync = syncItem(items);
    assert.deepEqual([sync.title, sync.icon, "checked" in sync], ["Sync animations", "outline-wave-audio", false]);
    // Turned on, the clocks start over from now, and each kind's nodes take a key that starts them again together.
    await open("Sync animations");
    const start = clock;
    items = await open();
    assert.equal(syncItem(items).checked, true);
    host.section();
    const first = marks();
    assert.ok(first.spins[0] && first.sweeps[0] && first.pulse, "spinners, sweeps and pulses are keyed by their beats");
    assert.equal(first.spins[0], first.spins[1], "spinners share a key");
    assert.equal(first.sweeps[0], first.sweeps[1], "and so do sweeps");
    // On the spinner's beat, the spinners take new keys, so they start again together; the rest keep theirs.
    clock = start + 900;
    await flush(1);
    const spun = marks();
    assert.notEqual(spun.spins[0], first.spins[0]);
    assert.equal(spun.spins[0], spun.spins[1]);
    assert.deepEqual(spun.sweeps, first.sweeps);
    assert.equal(spun.pulse, first.pulse);
    assert.notEqual(spun.version("Draft the client report"), first.version("Draft the client report"), "a spinning row is built again");
    assert.equal(spun.version("Fix the login bug"), first.version("Fix the login bug"), "a row with nothing on that beat isn't");
    // On the sweep's and the pulse's beat, so do the sweeps and the pulse.
    clock = start + 1730;
    await flush(2);
    const swept = marks();
    assert.ok(swept.sweeps.every((keys, at) => keys !== first.sweeps[at]));
    assert.notEqual(swept.pulse, first.pulse);
    assert.notEqual(swept.version("Fix the login bug"), first.version("Fix the login bug"));
    // Turned off, they're keyed by nothing again.
    await open("Sync animations");
    off = marks();
    assert.deepEqual([off.spins, off.sweeps, off.pulse], [[undefined, undefined], ["", ""], undefined]);
});

test("a session's background work lists under it, before its subagents, and a shell command's menu stops it", async () => {
    const now = Date.now();
    const server = liveServer({
        sub_1: {
            id: "sub_1",
            parentID: "ses_2",
            title: "Read the docs",
            time: { created: now - 4900, busy: now - 4900, idle: now - 4800 },
            location: { directory: "/Users/me" },
        },
    });
    const command = "npm test --watch\n  --verbose";
    server.jobs.push(
        { id: "sh_1", sessionID: "ses_2", kind: "shell", status: "running", title: command, command, shellID: "sh_1", time: { started: now - 120000 } },
        { id: "img_1", sessionID: "ses_2", kind: "image", status: "running", path: "/Users/me/banner.png", model: "m", time: { started: now - 60000 } },
        { id: "sh_2", sessionID: "ses_1", kind: "shell", status: "running", title: "sleep 60", command: "sleep 60", shellID: "sh_2", time: { started: now } },
    );
    /** @type {any[]} */
    const opened = [];
    /** @type {any} */
    let menu;
    const host = load({
        services: Object.assign(server.services, {
            Tabs: {
                List: () => [],
                Open: (/** @type {any} */ spec) => opened.push(spec) && "tab",
                Close() {},
            },
            Menu: {
                OpenAsync: async (/** @type {any} */ spec) => {
                    menu = spec;
                    return spec.items[0].id;
                },
            },
        }),
    });
    await flush();
    const rows = () => host.section().rows;
    /** @param {string} title */
    const at = (title) => lines(rows()).findIndex((line) => line.startsWith(title));
    /** @param {number} index */
    const hover = (index) => find(rows()[index], (item) => item.type === "frame").props.onHover({ entered: true });
    /** @param {number} index */
    const chevron = (index) => find(rows()[index], (item) => item.props && String(item.props.key).endsWith("\nexpand"));

    // A session with only background work offers to show it.
    hover(at("Fix the login bug"));
    await flush();
    assert.equal(chevron(at("Fix the login bug")).props.label, "Show background work");
    // One with subagents too lists its background work first, newest first, then its subagents.
    const start = at("Explore the code");
    hover(start);
    await flush();
    assert.equal(chevron(start).props.label, "Show background work and subagents");
    chevron(start).props.onPress();
    await flush();
    let shown = rows().slice(start + 1, start + 4);
    assert.deepEqual(
        shown.map((row) => texts(row)[0]),
        ["banner.png", "npm test --watch", "Read the docs"],
    );
    // Each shows its kind's icon, and its title sweeps as it runs; the hint holds the whole command.
    assert.equal(find(shown[0], (item) => item.type === "icon").content, "photo");
    assert.equal(find(shown[1], (item) => item.type === "icon").content, "terminal");
    assert.ok(find(shown[1], (item) => item.props && typeof item.props.loop === "string" && item.props.loop.startsWith("slide:")));
    const frame = find(shown[1], (item) => item.type === "frame");
    assert.equal(frame.props.help, `Background command\n${command}`);
    // Pressing it opens its session.
    frame.props.onPress();
    assert.equal(opened[opened.length - 1].sessionId, "ses_2");
    // An image has no menu. A shell command's menu stops it, and its event takes it off the list.
    hover(start + 1);
    assert.ok(!find(rows()[start + 1], (item) => item.type === "iconButton"));
    hover(start + 2);
    await find(rows()[start + 2], (item) => item.type === "iconButton").props.onPress();
    await flush();
    assert.deepEqual(
        menu.items.map((/** @type {any} */ item) => item.title),
        ["Stop command"],
    );
    assert.ok(server.requests.some((request) => request.method === "POST" && request.path === "/api/experimental/job/sh_1/cancel"));
    server.events["experimental.job."].Fire({
        type: "experimental.job.updated",
        data: { info: { id: "sh_1", sessionID: "ses_2", kind: "shell", status: "cancelled" } },
        serverId: "local",
    });
    shown = rows().slice(start + 1, start + 3);
    assert.deepEqual(
        shown.map((row) => texts(row)[0]),
        ["banner.png", "Read the docs"],
    );
});

test("archiving a session, however it's archived, stops its agent, its subagents and their background work, quietly", async () => {
    const now = Date.now();
    const server = liveServer({
        sub_1: {
            id: "sub_1",
            parentID: "ses_1",
            title: "Run the tests",
            time: { created: now - 4900, busy: now - 4900 },
            location: { directory: "/Users/me/work" },
        },
    });
    server.jobs.push(
        { id: "sh_1", sessionID: "ses_1", kind: "shell", status: "running", title: "npm run dev", time: { started: now } },
        { id: "sh_2", sessionID: "sub_1", kind: "shell", status: "running", title: "npm test --watch", time: { started: now } },
        { id: "sh_3", sessionID: "ses_2", kind: "shell", status: "running", title: "sleep 60", time: { started: now } },
    );
    const host = load({ services: server.services });
    await flush();
    for (const id of ["ses_1", "sub_1", "ses_2"]) server.events["session."].Fire({ type: "session.execution.started", data: { sessionID: id }, serverId: "local" });
    await flush();
    const posts = () => server.requests.filter((request) => request.method === "POST").map((request) => request.path);

    // Archived outside the section, as Cmd+Shift+S does: OpenCode stops nothing, so the section does.
    server.requests.splice(0);
    server.sessions.ses_1.time = Object.assign({}, server.sessions.ses_1.time, { archived: Date.now() });
    server.events["session."].Fire({ type: "session.archived", data: { sessionID: "ses_1" }, serverId: "local" });
    await flush();
    const stopped = posts();
    assert.deepEqual(stopped.slice().sort(), [
        "/api/experimental/job/sh_1/cancel?quiet=true",
        "/api/experimental/job/sh_2/cancel?quiet=true",
        "/api/session/ses_1/interrupt",
        "/api/session/sub_1/interrupt",
    ]);
    // The agents stop before their jobs do, so none starts more work.
    assert.ok(stopped.slice(0, 2).every((path) => path.endsWith("/interrupt")));
    // The other session's work goes on.
    const row = host.section().rows[lines(host.section().rows).findIndex((line) => line.startsWith("Explore the code"))];
    assert.ok(find(row, (item) => item.type === "loader"));

    // A session restored before the section gets to it keeps running.
    server.requests.splice(0);
    server.events["session."].Fire({ type: "session.archived", data: { sessionID: "ses_2" }, serverId: "local" });
    await flush();
    assert.deepEqual(posts(), []);
});

test("Archive group names the sessions inside that still run, and archiving stops them", async () => {
    const server = liveServer();
    server.jobs.push({ id: "sh_1", sessionID: "ses_1", kind: "shell", status: "running", title: "npm run dev", time: { started: Date.now() } });
    const menu = menus();
    /** @type {any[]} */
    const asked = [];
    let answer = false;
    const host = load({
        services: Object.assign(server.services, {
            Menu: menu.Menu,
            Dialog: {
                Open() {},
                Close() {},
                IsOpen: () => false,
                ConfirmAsync: async (/** @type {any} */ spec) => {
                    asked.push(spec);
                    return answer;
                },
                PromptAsync: async () => null,
                SelectAsync: async () => null,
            },
        }),
    });
    await flush();
    const archive = async () => {
        const { rows } = host.section();
        const row = rows[lines(rows).findIndex((line) => line.startsWith("Work"))];
        menu.pick.title = "Archive group";
        await find(row, (item) => item.type === "frame").props.onContextMenu({ x: 0, y: 0 });
        await flush();
    };

    await archive();
    assert.equal(asked.length, 1);
    assert.equal(
        asked[0].body,
        "The group, its subgroups and the 1 session inside are archived, and their tabs close. “Fix the login bug” is still running: it stops, with its subagents and background work. You can restore the group later, then restore each session you want back from its own menu.",
    );
    assert.equal(asked[0].confirmLabel, "Stop and archive");
    assert.ok(!server.requests.some((request) => request.method === "PATCH" || request.path.endsWith("/interrupt")), "cancelled, nothing changes");

    answer = true;
    await archive();
    assert.ok(server.requests.some((request) => request.method === "PATCH" && request.path === "/api/session/ses_1" && request.body.archived === true));
    assert.ok(server.requests.some((request) => request.method === "POST" && request.path === "/api/session/ses_1/interrupt"));
    assert.ok(server.requests.some((request) => request.method === "POST" && request.path === "/api/experimental/job/sh_1/cancel?quiet=true"));
});

/**
 * The live server with a Dialog that answers `answer.value` and keeps what it asked, and the session menu of the row
 * whose line starts with a title.
 * @param {ReturnType<typeof liveServer>} server
 */
function askingHost(server) {
    const menu = menus();
    /** @type {any[]} */
    const asked = [];
    const answer = { value: false };
    const host = load({
        services: Object.assign(server.services, {
            Menu: menu.Menu,
            Dialog: {
                Open() {},
                Close() {},
                IsOpen: () => false,
                ConfirmAsync: async (/** @type {any} */ spec) => {
                    asked.push(spec);
                    return answer.value;
                },
                PromptAsync: async () => null,
                SelectAsync: async () => null,
            },
        }),
    });
    /** Opens the menu of the session titled `title`, with Option held when `alt`, and picks `pick`. @param {string} title @param {string} pick @param {boolean} [alt] */
    const pickIn = async (title, pick, alt) => {
        const { rows } = host.section();
        const row = rows[lines(rows).findIndex((line) => line.startsWith(title))];
        menu.pick.title = pick;
        await find(row, (item) => item.type === "frame").props.onContextMenu({ x: 0, y: 0, alt: !!alt });
        await flush();
        return menu.opened().items.map((/** @type {any} */ item) => item.title || "-");
    };
    return { host, asked, answer, pickIn };
}

test("archiving a session that runs, waits for an answer or has background work asks first, and stops it all once confirmed", async () => {
    const server = liveServer();
    const { asked, answer, pickIn } = askingHost(server);
    await flush();
    const archives = () => server.requests.filter((request) => request.method === "PATCH" && request.body.archived === true).map((request) => request.path);

    // Nothing goes on in it: it archives at once.
    assert.ok((await pickIn("Explore the code", "Archive")).includes("Archive"));
    assert.deepEqual([asked.length, archives()], [0, ["/api/session/ses_2"]]);

    server.events["session."].Fire({ type: "session.execution.started", data: { sessionID: "ses_1" }, serverId: "local" });
    await flush();
    assert.ok((await pickIn("Fix the login bug", "Archive…")).includes("Archive…"), "the menu says it asks");
    assert.equal(asked.length, 1);
    assert.deepEqual([asked[0].title, asked[0].confirmLabel], ['Archive session "Fix the login bug"?', "Stop and archive"]);
    assert.equal(
        asked[0].body,
        "“Fix the login bug” is still running. Archiving it stops everything it runs: its agent, its subagents and their background work. You can restore the session later, from the Archive view.",
    );
    assert.deepEqual(archives(), ["/api/session/ses_2"], "cancelled, it stays");
    assert.ok(!server.requests.some((request) => request.path === "/api/session/ses_1/interrupt"));

    answer.value = true;
    await pickIn("Fix the login bug", "Archive…");
    assert.deepEqual(archives(), ["/api/session/ses_2", "/api/session/ses_1"]);
    assert.ok(server.requests.some((request) => request.method === "POST" && request.path === "/api/session/ses_1/interrupt"));
});

test("a session whose agent is done but whose background work runs asks before it's archived too", async () => {
    const server = liveServer();
    server.jobs.push({ id: "sh_1", sessionID: "ses_1", kind: "shell", status: "running", title: "npm run dev", time: { started: Date.now() } });
    const { asked, pickIn } = askingHost(server);
    await flush();
    await pickIn("Fix the login bug", "Archive…");
    assert.equal(asked.length, 1);
    assert.match(asked[0].body, /^“Fix the login bug” still has background work running\. Archiving it stops everything it runs/);
    assert.ok(!server.requests.some((request) => request.method === "PATCH"), "cancelled, it stays");
});

test("deleting a session with work going on says the work stops, even one that looks empty", async () => {
    const now = Date.now();
    const server = liveServer({
        ses_3: { id: "ses_3", title: "Just started", time: { created: now - 1000 }, location: { directory: "/Users/me" }, tokens: { input: 0, output: 0 } },
    });
    const { asked, answer, pickIn } = askingHost(server);
    await flush();
    // A new session is deleted at once, without asking.
    assert.deepEqual((await pickIn("Just started", "Delete")).slice(-1), ["Delete"]);
    assert.equal(asked.length, 0);
    assert.ok(server.requests.some((request) => request.method === "DELETE" && request.path === "/api/session/ses_3"));

    server.events["session."].Fire({ type: "session.execution.started", data: { sessionID: "ses_1" }, serverId: "local" });
    await flush();
    answer.value = true;
    await pickIn("Fix the login bug", "Delete…", true);
    assert.equal(asked.length, 1);
    assert.deepEqual([asked[0].confirmLabel, asked[0].destructive], ["Stop and delete", true]);
    assert.equal(
        asked[0].body,
        "“Fix the login bug” is still running. Deleting it stops everything it runs. The session, its messages and its subagent sessions are deleted for good. This can't be undone.",
    );
    assert.ok(server.requests.some((request) => request.method === "DELETE" && request.path === "/api/session/ses_1"));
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

test("from Desktop 2.7.0 a line that can't be dragged sits over the section, with room under the search field; on any version the field and rows line up with the app's icons", async () => {
    const rule = (/** @type {any} */ host) => find(host.section().root, (item) => item.props && item.props.key === "sg-top-rule");
    const toolbar = (/** @type {any} */ host) => find(host.section().root, (item) => item.props && item.props.key === "sg-toolbar");
    const field = (/** @type {any} */ host) => find(host.section().root, (item) => item.type === "field");
    const before = load({ demo: "overview" });
    await flush();
    assert.equal(rule(before), undefined, "Desktop 2.6.7 draws the section at the top of the sidebar");
    assert.equal(toolbar(before).props.mb, 0, "nor the space under the field that goes with it");
    // On every version, the search field and the rows' icons line up with the app's own icons.
    assert.equal(field(before).props.ml, 9);
    assert.equal(find(groupRowOf(before, "Research"), (item) => item.type === "frame").props.pl, 9);
    for (const version of ["2.7.0", "2.7.0-beta.1", "2.8.1", "3.0.0"]) {
        const host = load({ demo: "overview", services: { App: { Locale: () => "en", Version: version } } });
        await flush();
        const top = rule(host);
        assert.ok(top, version);
        assert.equal(host.section().root.children[0].props.key, "sg-top-rule", "first, over the toolbar");
        assert.ok(!top.props.onDrag && !top.props.onHover && !top.props.cursor, "it can't be dragged");
        assert.equal(find(top, (item) => item.type === "divider").props.color, "border-weak");
        assert.equal(toolbar(host).props.mb, 3);
        assert.equal(field(host).props.ml, 9);
    }
    const { versionAtLeast } = require("../gui/sidebar.js");
    for (const version of ["2.6.7", "2.6.10", "1.9.9", "", "dev"]) assert.equal(versionAtLeast(version, "2.7.0"), false, version);
    assert.equal(versionAtLeast(undefined, "2.7.0"), false);
    assert.equal(versionAtLeast("2.10.0", "2.7.0"), true);
});

/** Presses the row that starts with `title`. @param {any} host @param {string} title */
function pressRow(host, title) {
    const { rows } = host.section();
    const at = lines(rows).findIndex((line) => line.startsWith(title));
    find(rows[at], (item) => item.type === "frame").props.onPress();
}

test("the line under the list stays where it was dragged, and only rows that outgrow it push it down", async () => {
    const host = load({ demo: "overview" });
    await flush();
    // Folded, the Unread group leaves room for a group to grow before the line reaches HEIGHT.grow.
    pressRow(host, "Unread");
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

test("rows push the line under the list down no further than HEIGHT.grow, so the list scrolls instead", async () => {
    const { HEIGHT } = require("../gui/prefs.js");
    const host = load({ demo: "subagents" });
    await flush();
    const fits = rowsHeight(host.section().rows);
    assert.ok(fits < HEIGHT.grow);
    dragLine(host, fits);
    pressRow(host, "Open source");
    pressRow(host, "Research");
    assert.ok(rowsHeight(host.section().rows) > HEIGHT.grow);
    assert.equal(host.section().list.props.h, HEIGHT.grow);
    // Dragged lower by the user, the line goes as far as it's dragged.
    dragLine(host, HEIGHT.grow + 50);
    assert.equal(host.section().list.props.h, HEIGHT.grow + 50);
});

/** The toolbar's archive button. @param {any} host */
const archiveButton = (host) => find(host.section().root, (item) => item.type === "iconButton" && item.props.key === "sg-archived");

test("the Archive view shows archived sessions and groups in their group tree, with the way back", async () => {
    const host = load({ demo: "archive" });
    await flush();
    const { rows, root, list } = host.section();
    const shown = lines(rows);
    // The heading sits over the list, not in it, so it stays in sight as the archive scrolls.
    assert.ok(!shown.some((line) => line.startsWith("Archived")));
    const heading = find(root, (item) => item.props && item.props.key === "sg-archive-head");
    assert.deepEqual(texts(heading), ["Archived", "5", "Back to sessions"]);
    const back = find(heading, (item) => item.type === "frame" && item.props.key === "sg-archive-back");
    assert.equal(back.props.label, "Back to sessions");
    assert.ok(find(back, (item) => item.type === "icon" && item.content === "chevron-left"));
    assert.equal(find(back, (item) => item.type === "text").props.weight, "regular");
    // The archived group tree holds the archived sessions and groups, with their counts.
    assert.ok(shown.some((line) => line.startsWith("Acme Store 5")));
    assert.ok(shown.some((line) => line.startsWith("Checkout 1")));
    assert.ok(shown.some((line) => line.startsWith("Holiday sale 2")));
    assert.ok(shown.some((line) => line.startsWith("Mobile app 1")));
    for (const title of ["Coupon codes apply twice", "Holiday banner on the home page", "Gift card checkout", "Add tests for the cart screen", "Plan the Q3 roadmap"])
        assert.ok(shown.some((line) => line.startsWith(title)), `${title} shows`);
    // Active sessions, and groups with nothing archived, stay out.
    assert.ok(!shown.some((line) => line.startsWith("Fix rounding in invoice totals")));
    assert.ok(!shown.some((line) => line.startsWith("Open source")));
    assert.ok(!shown.some((line) => line.startsWith("Ungrouped")));
    // The way back shows the active list again, with archived sessions and groups out of it.
    back.props.onPress();
    const active = lines(host.section().rows);
    assert.ok(active.some((line) => line.startsWith("Fix rounding in invoice totals")));
    assert.ok(!active.some((line) => line.startsWith("Holiday sale")));
    assert.ok(!active.some((line) => line.startsWith("Coupon codes apply twice")));
});

test("the archive button switches to its own view, and the Archive view folds groups on its own", async () => {
    const host = load({ demo: "overview" });
    await flush();
    assert.equal(archiveButton(host).props.pressed, false);
    archiveButton(host).props.onPress();
    assert.equal(archiveButton(host).props.pressed, true);
    assert.equal(archiveButton(host).props.label, "Back to active sessions");
    const { root, rows } = host.section();
    assert.equal(find(root, (item) => item.type === "field").props.placeholder, "Search archived sessions and groups");
    assert.equal(find(root, (item) => item.type === "iconButton" && item.props.key === "sg-new-group").props.disabled, true);
    let shown = lines(rows);
    assert.ok(!shown.some((line) => line.startsWith("Fix rounding in invoice totals")));
    // Mobile app is collapsed in the active list, but the Archive view keeps its own fold of the same tree.
    assert.ok(shown.some((line) => line.startsWith("Add tests for the cart screen")));
    pressRow(host, "Acme Store");
    assert.ok(!lines(host.section().rows).some((line) => line.startsWith("Checkout")));
    // Back in the active list, its groups keep their own fold.
    archiveButton(host).props.onPress();
    shown = lines(host.section().rows);
    assert.ok(shown.some((line) => line.startsWith("Checkout")));
    assert.ok(!shown.some((line) => line.startsWith("Push notification opt-in screen")));
    assert.equal(find(host.section().root, (item) => item.type === "field").props.placeholder, "Search sessions and groups");
});

test("switching to the Archive view and back swaps in the other view's own list, fading it in, and the line stays put", async () => {
    const host = load({ demo: "overview" });
    await flush();
    dragLine(host, 200);
    const before = host.section();
    assert.equal(before.list.props.h, 200);
    assert.equal(before.list.props.key, "sg-list");
    archiveButton(host).props.onPress();
    const { root, list } = host.section();
    const box = find(root, (item) => item.props && item.props.key === "sg-archive-view");
    assert.equal(box.props.enter, "fade");
    assert.equal(box.props.exit, "none");
    assert.equal(list.props.key, "sg-archive-list");
    const heading = find(box, (item) => item.props && item.props.key === "sg-archive-head");
    // The heading and the space under it come out of the list's height.
    assert.equal(heading.props.h + 6 + list.props.h, 200);
    archiveButton(host).props.onPress();
    const back = host.section();
    assert.equal(back.list.props.key, "sg-list");
    assert.equal(find(back.root, (item) => item.props && item.props.key === "sg-active-view").props.enter, "fade");
    assert.equal(back.list.props.h, 200);
    assert.ok(!find(back.root, (item) => item.props && item.props.key === "sg-archive-head"));
});

test("the list doesn't fade in when it's first drawn, nor with reduced motion", async () => {
    const host = load({ demo: "overview" });
    await flush();
    assert.equal(find(host.section().root, (item) => item.props && item.props.key === "sg-active-view").props.enter, "none");
    host.view.reducedMotion = true;
    archiveButton(host).props.onPress();
    assert.equal(find(host.section().root, (item) => item.props && item.props.key === "sg-archive-view").props.enter, "none");
});

test("the Archive view searches the archive, while the active search still finds archived sessions", async () => {
    const host = load({ demo: "archive" });
    await flush();
    const editor = find(host.section().root, (item) => item.type === "field").props.editor;
    editor.SetText("rounding");
    let shown = lines(host.section().rows);
    assert.ok(!shown.some((line) => line.startsWith("Fix rounding in invoice totals")));
    assert.ok(shown.some((line) => line.includes("Nothing matches")));
    editor.SetText("cart");
    shown = lines(host.section().rows);
    assert.ok(shown.some((line) => line.startsWith("Add tests for the cart screen")));
    assert.ok(!shown.some((line) => line.startsWith("Upgrade React Native")));
    // In the active list, the same search finds the archived session too.
    archiveButton(host).props.onPress();
    shown = lines(host.section().rows);
    assert.ok(shown.some((line) => line.startsWith("Add tests for the cart screen")));
});

test("archived sessions leave the active counts, and an empty Archive view says so", async () => {
    const now = Date.now();
    const server = liveServer({
        ses_3: {
            id: "ses_3",
            title: "Old work",
            time: { created: now - 20000, busy: now - 18000, idle: now - 15000, viewed: now - 15000, archived: now - 10000 },
            metadata: { "session-groups": { group: "Work" } },
            location: { directory: "/Users/me/work" },
            tokens: { input: 10, output: 10 },
        },
    });
    const host = load({ services: server.services });
    await flush();
    const count = (/** @type {string} */ title) => {
        const { rows } = host.section();
        const row = rows[lines(rows).findIndex((line) => line.startsWith(title))];
        const badge = find(row, (item) => item.type === "text" && /^\d+$/.test(String(item.content)));
        return badge && badge.content;
    };
    assert.equal(count("Work"), "1");
    assert.ok(!lines(host.section().rows).some((line) => line.startsWith("Old work")));
    archiveButton(host).props.onPress();
    const archived = lines(host.section().rows);
    assert.ok(archived.some((line) => line.startsWith("Work 1")));
    assert.ok(archived.some((line) => line.startsWith("Old work")));
    assert.ok(!archived.some((line) => line.startsWith("Fix the login bug")));
    assert.equal(count("Work"), "1");
    // A server with nothing archived shows the empty Archive view.
    const empty = load({ services: liveServer().services });
    await flush();
    archiveButton(empty).props.onPress();
    assert.ok(lines(empty.section().rows).some((line) => line.includes("No archived sessions or groups.")));
});

test("the toolbar's ⋮ button opens a menu with Refresh, in place of the Refresh button, and Show Unread turns to Hide Unread", async () => {
    /** @type {any} */
    let opened;
    /** @type {string | undefined} */
    let pick;
    const host = load({
        // A scene that starts with the Unread group hidden.
        demo: "questions",
        services: {
            Menu: {
                OpenAsync: async (/** @type {any} */ spec) => {
                    opened = spec;
                    const item = spec.items.find((/** @type {any} */ entry) => entry.title === pick);
                    return item ? item.id : null;
                },
            },
        },
    });
    await flush();
    const { root } = host.section();
    assert.ok(!find(root, (item) => item.props && item.props.key === "sg-refresh"), "no Refresh button");
    const button = () => find(host.section().root, (item) => item.type === "iconButton" && item.props.key === "sg-more");
    assert.equal(button().props.icon, "dots-vertical");
    assert.equal(button().props.menuTrigger, true);
    /** Opens the menu, picking `title`, and gives the menu's items. @param {string} [title] */
    const open = async (title) => {
        pick = title;
        await button().props.onPress();
        await flush();
        return opened.items;
    };
    let items = await open();
    assert.equal(opened.anchorKey, "sg-more");
    assert.deepEqual(
        items.map((/** @type {any} */ item) => item.title || item.kind),
        ["Show Unread", "separator", "Sort groups by", "separator", "Sync animations", "Refresh", "separator", "Settings…"],
    );
    assert.equal(items[0].icon, "notifications");
    assert.ok(!("checked" in items[0]), "no tick");
    await open("Show Unread");
    items = await open();
    // While the Unread group shows, its grace period follows Hide Unread.
    assert.deepEqual(
        items.map((/** @type {any} */ item) => item.title || item.kind),
        ["Hide Unread", "Unread grace period", "separator", "Sort groups by", "separator", "Sync animations", "Refresh", "separator", "Settings…"],
    );
    assert.equal(items[0].icon, "notifications");
    await open("Hide Unread");
    items = await open();
    assert.deepEqual(
        items.map((/** @type {any} */ item) => item.title || item.kind),
        ["Show Unread", "separator", "Sort groups by", "separator", "Sync animations", "Refresh", "separator", "Settings…"],
    );
});

/** The Unread group's rows: its own, then its sessions'. @param {any[]} rows */
const unreadRows = (rows) => rows.filter((row) => row.props.key.startsWith("r\n"));

test("the Unread group sits on top with what runs, is unread or waits, which stay in their own groups too", async () => {
    const host = load({ demo: "unread" });
    await flush();
    const { rows } = host.section();
    const shown = lines(rows);
    const unread = unreadRows(rows).map((row) => texts(row)[0]);
    assert.equal(rows[0], unreadRows(rows)[0], "it's the first row");
    // Waiting for your answer first, then running, then with background work running, then unread, each newest first.
    // Release quickparse 1.0 waits for its subagent's answer. Triage new issues is unread, with a script still running.
    assert.deepEqual(unread, [
        "Unread",
        "Release quickparse 1.0",
        "Pick a feature flag service",
        "Upgrade React Native to 0.76",
        "Fix rounding in invoice totals",
        "Deploy the docs site",
        "Triage new issues",
        "Add Apple Pay to checkout",
        "Move CI to GitHub Actions",
    ]);
    assert.equal(texts(rows[0])[1], "8");
    // They show in their own groups too, and read sessions don't show in Unread.
    assert.equal(shown.filter((line) => line.startsWith("Fix rounding in invoice totals")).length, 2);
    assert.ok(!unread.includes("Weekly dependency updates"));
    // No subagents under them there, even the ones their group's copies show, until their own chevron shows them.
    assert.ok(!unread.includes("Run the checkout tests"));
    const fix = unreadRows(rows).find((row) => texts(row)[0] === "Fix rounding in invoice totals");
    find(fix, (item) => item.type === "frame").props.onHover({ entered: true });
    const hot = unreadRows(host.section().rows).find((row) => texts(row)[0] === "Fix rounding in invoice totals");
    // Nothing drops onto them, as onto no session's row, and they hold no drag handle: they're only copies.
    assert.ok(!find(hot, (item) => item.type === "dropZone"));
    assert.ok(!find(hot, (item) => item.type === "dragItem"));
    // Their copies in their groups do.
    const own = host.section().rows.find((row) => !row.props.key.startsWith("r\n") && texts(row)[0] === "Fix rounding in invoice totals");
    find(own, (item) => item.type === "frame").props.onHover({ entered: true });
    assert.ok(find(host.section().rows.find((row) => row.props.key === own.props.key), (item) => item.type === "dragItem"));
});

test("a session in the Unread group lists only the subagents still going on, on its own, and its copy in its group lists them all", async () => {
    const host = load({ demo: "unread" });
    await flush();
    /** Each title the Unread group shows, and each title the rest of the list does. */
    const split = () => {
        const rows = host.section().rows;
        const inUnread = new Set(unreadRows(rows));
        return {
            unread: unreadRows(rows).map((row) => texts(row)[0]),
            rest: rows.filter((row) => !inUnread.has(row)).map((row) => texts(row)[0]),
        };
    };
    /** Hovers the row titled `title`, in the Unread group or in its group, and gives its chevron. @param {string} title @param {boolean} inUnread */
    const chevron = (title, inUnread) => {
        const row = () => host.section().rows.find((item) => item.props.key.startsWith("r\n") === inUnread && texts(item)[0] === title);
        find(row(), (item) => item.type === "frame").props.onHover({ entered: true });
        return find(row(), (item) => item.props && String(item.props.key).endsWith("\nexpand"));
    };
    /** Presses the chevron of the row titled `title`. @param {string} title @param {string} label @param {boolean} [inUnread] */
    const expand = (title, label, inUnread = true) => {
        const button = chevron(title, inUnread);
        assert.equal(button.props.label, label);
        button.props.onPress();
    };
    expand("Fix rounding in invoice totals", "Show subagents");
    let { unread, rest } = split();
    const at = unread.indexOf("Fix rounding in invoice totals");
    // Only its running subagent: the one that's done isn't listed there.
    assert.deepEqual(unread.slice(at + 1, at + 3), ["Run the checkout tests", "Deploy the docs site"]);
    assert.ok(!rest.includes("Run the checkout tests"), "its copy in its group stays collapsed");
    // A subagent there expands on its own too.
    expand("Run the checkout tests", "Show subagents");
    ({ unread, rest } = split());
    assert.ok(unread.includes("Bisect the flaky tax test"));
    assert.ok(!rest.includes("Bisect the flaky tax test"));
    // A subagent whose own subagents are all done has no chevron there.
    expand("Upgrade React Native to 0.76", "Show subagents");
    assert.ok(split().unread.includes("Check native modules for 0.76"));
    assert.ok(!chevron("Check native modules for 0.76", true));
    // A session with background work shows it there first, then the subagents still going on.
    expand("Release quickparse 1.0", "Show background work and subagents");
    ({ unread } = split());
    const release = unread.indexOf("Release quickparse 1.0");
    assert.deepEqual(unread.slice(release + 1, release + 4), ["release-banner.png", "pnpm test --watch", "Check for breaking changes"]);
    assert.ok(!unread.includes("Draft the changelog"));
    // In its group, the same session lists every subagent.
    expand("Fix rounding in invoice totals", "Show subagents", false);
    ({ rest } = split());
    const own = rest.indexOf("Fix rounding in invoice totals");
    assert.deepEqual(rest.slice(own + 1, own + 3), ["Run the checkout tests", "Find where totals are rounded"]);
});

test("hovering a session's copy in the Unread group loads its subagents while something goes on in it, to tell which still run", async () => {
    const now = Date.now();
    /** @param {string} id @param {string} title */
    const subagent = (id, title) => ({
        id,
        parentID: "ses_2",
        title,
        time: { created: now - 4000, busy: now - 4000, idle: now - 3500 },
        location: { directory: "/Users/me" },
    });
    const server = liveServer({ sub_1: subagent("sub_1", "Read the docs"), sub_2: subagent("sub_2", "Run the tests") });
    const services = Object.assign(server.services, {
        Menu: {
            OpenAsync: async (/** @type {any} */ spec) => spec.items.find((/** @type {any} */ item) => item.title === "Show Unread").id,
        },
    });
    const host = load({ services });
    await flush();
    await find(host.section().root, (item) => item.type === "iconButton" && item.props.key === "sg-more").props.onPress();
    await flush();
    // The full list, not the probe's one.
    const loads = () => server.requests.filter((request) => request.path.startsWith("/api/session?parentID=ses_2&") && !request.path.endsWith("limit=1")).length;
    const copy = () => unreadRows(host.section().rows).find((row) => texts(row)[0] === "Explore the code");
    /** @param {boolean} entered */
    const hover = (entered) => find(copy(), (item) => item.type === "frame").props.onHover({ entered });
    // Unread and done, nothing goes on in it: hovering loads nothing.
    hover(true);
    await flush();
    assert.equal(loads(), 0);
    hover(false);
    for (const id of ["ses_2", "sub_2"])
        server.events["session."].Fire({ type: "session.execution.started", data: { sessionID: id }, serverId: "local" });
    hover(true);
    await flush();
    assert.equal(loads(), 1);
    // Loaded once, it isn't loaded again on the next hover.
    hover(false);
    hover(true);
    await flush();
    assert.equal(loads(), 1);
    find(copy(), (item) => item.props && item.props.label === "Show subagents").props.onPress();
    await flush();
    const unread = unreadRows(host.section().rows).map((row) => texts(row)[0]);
    assert.ok(unread.includes("Run the tests"));
    assert.ok(!unread.includes("Read the docs"), "the one that's done isn't listed");
});

test("the Unread group shows its count with no sweep, spinner or question mark in its place, and its menu on hover", async () => {
    const host = load({ demo: "unread" });
    await flush();
    /** The Unread group's own row, hovered or not. @param {boolean} hovered */
    const head = (hovered) => {
        const row = unreadRows(host.section().rows)[0];
        find(row, (item) => item.type === "frame").props.onHover({ entered: hovered });
        return unreadRows(host.section().rows)[0];
    };
    /** @param {any} row */
    const badge = (row) => find(row, (item) => item.type === "text" && /^\d+$/.test(String(item.content)));
    for (const collapsed of [false, true]) {
        for (const hovered of [false, true]) {
            const row = head(hovered);
            assert.ok(!find(row, (item) => item.type === "loader" || (item.props && item.props.loop)), "nothing spins or sweeps");
            assert.ok(!find(row, (item) => item.props && item.props.label === "Waiting for your answer"), "no question mark");
            // On hover, its menu button takes the count's place, as on other groups.
            if (hovered) {
                assert.equal(find(row, (item) => item.type === "iconButton").props.icon, "outline-dots");
                assert.ok(!badge(row), "the count gives way to the menu button");
            } else {
                assert.equal(badge(row).content, "8");
                assert.ok(!find(row, (item) => item.type === "iconButton"));
            }
            const icon = hovered ? (collapsed ? "chevron-right" : "chevron-down") : "notifications";
            assert.equal(find(row, (item) => item.type === "icon").content, icon);
        }
        if (!collapsed) pressRow(host, "Unread");
    }
    // Collapsed, it hides its sessions, and its count turns the unread colour.
    head(false);
    const rows = unreadRows(host.section().rows);
    assert.equal(rows.length, 1);
    assert.equal(find(rows[0], (item) => item.props && item.props.radius === 9).props.fill, "accent");
});

test("the Unread group's menu, from its ⋯ button or a right-click, hides it as the ⋮ menu does", async () => {
    /** @type {any[]} */
    const opened = [];
    const host = load({
        demo: "unread",
        services: {
            Menu: {
                OpenAsync: async (/** @type {any} */ spec) => {
                    opened.push(spec);
                    return spec.items.find((/** @type {any} */ item) => item.title === "Hide Unread").id;
                },
            },
        },
    });
    await flush();
    const frame = find(unreadRows(host.section().rows)[0], (item) => item.type === "frame");
    frame.props.onHover({ entered: true });
    const button = find(unreadRows(host.section().rows)[0], (item) => item.type === "iconButton");
    await button.props.onPress();
    await flush();
    assert.equal(opened[0].anchorKey, button.props.key);
    assert.deepEqual(
        opened[0].items.map((/** @type {any} */ item) => [item.title, item.icon]),
        [
            ["Hide Unread", "notifications"],
            ["Unread grace period", "session-groups:clock"],
        ],
    );
    assert.equal(unreadRows(host.section().rows).length, 0, "it hides");
    // Shown again from the ⋮ menu, a right-click on it opens the same menu where the pointer is.
    host.ctx.GetService("Menu").OpenAsync = async (/** @type {any} */ spec) => {
        opened.push(spec);
        const item = spec.items.find((/** @type {any} */ entry) => entry.title === "Show Unread" || entry.title === "Hide Unread");
        return item.id;
    };
    await find(host.section().root, (item) => item.type === "iconButton" && item.props.key === "sg-more").props.onPress();
    await flush();
    assert.equal(unreadRows(host.section().rows).length > 0, true, "shown again");
    await find(unreadRows(host.section().rows)[0], (item) => item.type === "frame").props.onContextMenu({ x: 40, y: 120 });
    await flush();
    const menu = opened[opened.length - 1];
    assert.deepEqual([menu.x, menu.y, menu.items[0].title], [40, 120, "Hide Unread"]);
    assert.equal(unreadRows(host.section().rows).length, 0, "it hides again");
});

test("a session's menu in the Unread group has Jump to group in Move to group's place, which opens its group and scrolls to it", async () => {
    /** @type {any[]} */
    const opened = [];
    /** The item the next menu picks. */
    let pick = "";
    const host = load({
        demo: "unread",
        services: {
            Menu: {
                OpenAsync: async (/** @type {any} */ spec) => {
                    opened.push(spec);
                    const item = spec.items.find((/** @type {any} */ entry) => entry.title === pick);
                    return item ? item.id : null;
                },
            },
        },
    });
    await flush();
    /** The row of the session titled `title`, in the Unread group or in its group. @param {any[]} rows @param {string} title @param {boolean} inUnread */
    const at = (rows, title, inUnread) => rows.findIndex((row) => row.props.key.startsWith("r\n") === inUnread && texts(row)[0] === title);
    /** Opens the session's menu, picking `pick`, and gives its items' titles. @param {string} title @param {boolean} inUnread */
    const menu = async (title, inUnread) => {
        const row = () => {
            const { rows } = host.section();
            return rows[at(rows, title, inUnread)];
        };
        find(row(), (item) => item.type === "frame").props.onHover({ entered: true });
        await find(row(), (item) => item.type === "iconButton" && item.props.icon === "outline-dots").props.onPress();
        await flush();
        return opened[opened.length - 1].items.map((/** @type {any} */ item) => item.title || "-");
    };

    // Its group, Mobile app, is collapsed.
    const title = "Upgrade React Native to 0.76";
    assert.equal(at(host.section().rows, title, false), -1);
    pick = "Jump to group";
    // It runs, so archiving it asks first.
    assert.deepEqual(await menu(title, true), ["Mark as unread", "Rename…", "-", "Jump to group", "-", "Archive…"]);
    let { rows, list } = host.section();
    const row = at(rows, title, false);
    assert.ok(row >= 0, "its group opens");
    assert.equal(list.props.scrollToIndex, row, "and the list scrolls to it");
    // There, it moves as it did.
    pick = "";
    assert.deepEqual(await menu(title, false), ["Mark as unread", "Rename…", "-", "Move to group…", "-", "Archive…"]);

    // A session in no group jumps to Ungrouped, opening it.
    const loose = "Regex for UK postcodes";
    pressRow(host, "Ungrouped");
    pick = "Mark as unread";
    await menu(loose, false);
    pressRow(host, "Ungrouped");
    assert.equal(at(host.section().rows, loose, false), -1);
    pick = "Jump to group";
    await menu(loose, true);
    ({ rows, list } = host.section());
    assert.ok(at(rows, loose, false) >= 0);
    assert.equal(list.props.scrollToIndex, at(rows, loose, false));
});

test("Option held as a session's menu opens adds Delete… after Archive, which deletes the session once confirmed", async () => {
    /** @type {any} */
    let opened;
    let pick = "";
    /** @type {any[]} */
    const asked = [];
    const host = load({
        demo: "overview",
        services: {
            Menu: {
                OpenAsync: async (/** @type {any} */ spec) => {
                    opened = spec;
                    const item = spec.items.find((/** @type {any} */ entry) => entry.title === pick);
                    return item ? item.id : null;
                },
            },
            Dialog: {
                Open() {},
                Close() {},
                IsOpen: () => false,
                ConfirmAsync: async (/** @type {any} */ spec) => {
                    asked.push(spec);
                    return true;
                },
                PromptAsync: async () => null,
                SelectAsync: async () => null,
            },
        },
    });
    await flush();
    const title = "Retry failed payment webhooks";
    const row = () => {
        const { rows } = host.section();
        return rows[lines(rows).findIndex((line) => line.startsWith(title))];
    };
    const titles = () => opened.items.map((/** @type {any} */ item) => item.title || "-");
    find(row(), (item) => item.type === "frame").props.onHover({ entered: true });
    const button = () => find(row(), (item) => item.type === "iconButton" && item.props.icon === "outline-dots");
    await button().props.onPress({ kind: "press" });
    assert.deepEqual(titles(), ["Mark as unread", "Rename…", "-", "Move to group…", "-", "Archive"]);
    await button().props.onPress({ kind: "press", alt: true });
    assert.deepEqual(titles(), ["Mark as unread", "Rename…", "-", "Move to group…", "-", "Archive", "Delete…"]);
    const remove = opened.items[opened.items.length - 1];
    assert.equal(remove.danger, true);
    assert.equal(remove.icon, "trash");
    await find(row(), (item) => item.type === "frame").props.onContextMenu({ x: 0, y: 0 });
    assert.ok(!titles().includes("Delete…"), "a right-click without Option has no Delete…");
    pick = "Delete…";
    await find(row(), (item) => item.type === "frame").props.onContextMenu({ x: 0, y: 0, alt: true });
    await flush();
    assert.equal(asked.length, 1, "it asks first");
    assert.ok(!row(), "and the session is gone");
});

test("the Unread group hides while it holds nothing, while searching and in the Archive view", async () => {
    const now = Date.now();
    const server = liveServer({
        ses_2: {
            id: "ses_2",
            title: "Explore the code",
            time: { created: now - 5000, busy: now - 4000, idle: now - 3000, viewed: now - 3000 },
            location: { directory: "/Users/me" },
            tokens: { input: 10, output: 10 },
        },
    });
    const services = Object.assign(server.services, {
        Menu: {
            OpenAsync: async (/** @type {any} */ spec) => spec.items.find((/** @type {any} */ item) => item.title === "Show Unread").id,
        },
    });
    const host = load({ services });
    await flush();
    await find(host.section().root, (item) => item.type === "iconButton" && item.props.key === "sg-more").props.onPress();
    await flush();
    assert.equal(unreadRows(host.section().rows).length, 0, "nothing runs or is unread");
    server.events["session."].Fire({ type: "session.execution.started", data: { sessionID: "ses_2" }, serverId: "local" });
    assert.deepEqual(unreadRows(host.section().rows).map((row) => texts(row)[0]), ["Unread", "Explore the code"]);
    const editor = find(host.section().root, (item) => item.type === "field").props.editor;
    editor.SetText("explore");
    assert.equal(unreadRows(host.section().rows).length, 0, "not while searching");
    editor.SetText("");
    archiveButton(host).props.onPress();
    assert.equal(unreadRows(host.section().rows).length, 0, "not in the Archive view");
});

test("a session read from the Unread group keeps its place while you read it, then stays below the unread ones for 5 minutes, its wheel draining", async (t) => {
    const start = Date.now();
    let clock = start;
    t.mock.method(Date, "now", () => clock);
    const host = load({ demo: "unread" });
    await flush();
    const title = "Add Apple Pay to checkout";
    const order = () => unreadRows(host.section().rows).map((row) => texts(row)[0]);
    const copy = () => unreadRows(host.section().rows).find((row) => texts(row)[0] === title);
    const wheel = () => find(copy(), (item) => item.type === "progressCircle");
    const button = () => find(copy(), (item) => typeof item.props.key === "string" && item.props.key.endsWith("\nleave"));
    const before = order();
    find(copy(), (item) => item.type === "frame").props.onPress();
    await flush();
    assert.deepEqual(order(), before, "it keeps its place");
    const read = find({ children: unreadRows(host.section().rows) }, (item) => item.type === "text" && item.content === title);
    assert.equal(read.props.weight, "regular", "it's read");
    assert.ok(!wheel(), "no wheel while you read it");
    /** Its title is in the oldest sessions' colour. */
    const faded = () => {
        const node = find(copy(), (item) => item.type === "text" && item.content === title);
        return !!node && node.props.color === "text-weaker";
    };
    assert.ok(!faded());
    pressRow(host, "Retry failed payment webhooks");
    await flush();
    // Newer than the unread sessions below it, it still goes below them.
    assert.deepEqual(order(), before.filter((name) => name !== title).concat(title), "it stays below the unread ones once you leave it");
    assert.ok(faded(), "its title fades");
    assert.equal(wheel().props.percentage, 100);
    assert.equal(button().props.hover, "surface-press", "the wheel shows it can be pressed");
    assert.equal(button().props.help, "Leaving Unread in 5m 00s.\nClick to dismiss it now.");
    // It ends the row, right after the title as no time shows, and stays put as the menu button shows left of it on hover.
    /** What comes before the wheel in the row, and whether the wheel ends it. */
    const leftOf = () => {
        const parts = find(copy(), (item) => item.type === "frame").children;
        const at = parts.findIndex((item) => String(item.props.key).endsWith("\nleave"));
        return { node: parts[at - 1], last: at === parts.length - 1 };
    };
    assert.deepEqual([leftOf().node.type, leftOf().node.content, leftOf().last], ["text", title, true]);
    find(copy(), (item) => item.type === "frame").props.onHover({ entered: true });
    assert.deepEqual([leftOf().node.type, leftOf().last], ["iconButton", true]);
    clock = start + 150000;
    await flush();
    assert.equal(wheel().props.percentage, 50);
    assert.equal(button().props.help, "Leaving Unread in 2m 30s.\nClick to dismiss it now.");
    clock = start + 255000;
    await flush();
    assert.equal(button().props.help, "Leaving Unread in 45s.\nClick to dismiss it now.");
    clock = start + 300000;
    await flush();
    assert.deepEqual(order(), before.filter((name) => name !== title), "its time is up");
    assert.equal(texts(unreadRows(host.section().rows)[0])[1], "7");
});

test("opening a leaving session again starts its time over, and its wheel lets it go at once", async (t) => {
    const start = Date.now();
    let clock = start;
    t.mock.method(Date, "now", () => clock);
    const host = load({ demo: "unread" });
    await flush();
    const title = "Add Apple Pay to checkout";
    const order = () => unreadRows(host.section().rows).map((row) => texts(row)[0]);
    const copy = () => unreadRows(host.section().rows).find((row) => texts(row)[0] === title);
    const wheel = () => find(copy(), (item) => item.type === "progressCircle");
    const before = order();
    const open = () => find(copy(), (item) => item.type === "frame").props.onPress();
    open();
    pressRow(host, "Retry failed payment webhooks");
    clock = start + 120000;
    await flush();
    assert.equal(wheel().props.percentage, 60);
    open();
    await flush();
    assert.ok(!wheel(), "read again");
    clock = start + 240000;
    pressRow(host, "Retry failed payment webhooks");
    await flush();
    assert.equal(wheel().props.percentage, 100, "its time starts over");
    clock = start + 400000;
    await flush();
    assert.ok(wheel(), "5 minutes from when you left it again");
    const button = find(copy(), (item) => typeof item.props.key === "string" && item.props.key.endsWith("\nleave"));
    assert.equal(button.props.role, "button");
    button.props.onPress();
    assert.deepEqual(order(), before.filter((name) => name !== title), "it goes at once");
    clock = start + 420000;
    await flush();
    assert.deepEqual(order(), before.filter((name) => name !== title), "and stays gone");
});

test("Unread grace period picks how long a session you read stays, with a tick by the one picked, and None takes it out as you leave it", async (t) => {
    const start = Date.now();
    let clock = start;
    t.mock.method(Date, "now", () => clock);
    /** The menu item the stand-in menu picks: an item, or an item in a submenu. @type {string[]} */
    let pick = [];
    /** @type {any} */
    let opened;
    const host = load({
        demo: "unread",
        services: {
            Menu: {
                OpenAsync: async (/** @type {any} */ spec) => {
                    opened = spec;
                    let items = spec.items;
                    /** @type {any} */
                    let item;
                    for (const title of pick) {
                        item = items.find((/** @type {any} */ entry) => entry.title === title);
                        items = item ? item.children || [] : [];
                    }
                    return item ? item.id : null;
                },
            },
        },
    });
    await flush();
    /** Opens the ⋮ menu, picking `path`, and gives the grace period's submenu as it showed. @param {string[]} path */
    const choose = async (...path) => {
        pick = path;
        await find(host.section().root, (item) => item.type === "iconButton" && item.props.key === "sg-more").props.onPress();
        await flush();
        const item = opened.items.find((/** @type {any} */ entry) => entry.title === "Unread grace period");
        return item.children.map((/** @type {any} */ entry) => [entry.title, !!entry.checked]);
    };
    assert.deepEqual(await choose(), [
        ["15 mins", false],
        ["5 mins", true],
        ["1 min", false],
        ["None", false],
    ]);
    await choose("Unread grace period", "1 min");
    assert.deepEqual((await choose()).filter(([, checked]) => checked), [["1 min", true]]);
    const order = () => unreadRows(host.section().rows).map((row) => texts(row)[0]);
    const copy = (/** @type {string} */ title) => unreadRows(host.section().rows).find((row) => texts(row)[0] === title);
    const before = order();
    const apple = "Add Apple Pay to checkout";
    find(copy(apple), (item) => item.type === "frame").props.onPress();
    pressRow(host, "Retry failed payment webhooks");
    clock = start + 30000;
    await flush();
    const wheel = find(copy(apple), (item) => item.type === "progressCircle");
    assert.equal(wheel.props.percentage, 50, "half of a minute");
    clock = start + 60000;
    await flush();
    assert.ok(!copy(apple), "gone after a minute");
    // Picking None takes a session that's leaving out at once, and the next one you leave goes as you leave it.
    await choose("Unread grace period", "5 mins");
    const ci = "Move CI to GitHub Actions";
    find(copy(ci), (item) => item.type === "frame").props.onPress();
    pressRow(host, "Retry failed payment webhooks");
    await flush();
    assert.ok(find(copy(ci), (item) => item.type === "progressCircle"));
    await choose("Unread grace period", "None");
    assert.ok(!copy(ci), "None takes it out at once");
    // Marked unread again in its group, Apple Pay is back in the Unread group.
    pick = ["Mark as unread"];
    const { rows } = host.section();
    const own = rows.find((row) => !row.props.key.startsWith("r\n") && texts(row)[0] === apple);
    await find(own, (item) => item.type === "frame").props.onContextMenu({ x: 0, y: 0 });
    await flush();
    find(copy(apple), (item) => item.type === "frame").props.onPress();
    await flush();
    assert.ok(copy(apple), "kept while you read it");
    pressRow(host, "Retry failed payment webhooks");
    await flush();
    assert.deepEqual(order(), before.filter((name) => name !== apple && name !== ci), "gone as you leave it");
});

test("the Unread grace period is saved, 5 minutes unless picked otherwise", () => {
    const { normalize } = require("../gui/prefs.js");
    assert.equal(normalize({}).unreadGrace, 5);
    assert.equal(normalize({ unreadGrace: 15 }).unreadGrace, 15);
    assert.equal(normalize({ unreadGrace: 0 }).unreadGrace, 0);
    assert.equal(normalize({ unreadGrace: 7 }).unreadGrace, 5);
});

test("Mark as read takes a session out of the Unread group at once, the one leaving and the one you're reading too", async () => {
    /** The menu item the stand-in menu picks. */
    let pick = "";
    const host = load({
        demo: "unread",
        services: { Menu: { OpenAsync: async (/** @type {any} */ spec) => spec.items.find((/** @type {any} */ item) => item.title === pick).id } },
    });
    await flush();
    const order = () => unreadRows(host.section().rows).map((row) => texts(row)[0]);
    const copy = (/** @type {string} */ title) => unreadRows(host.section().rows).find((row) => texts(row)[0] === title);
    /** Picks `item` in the menu of the copy titled `title`. @param {string} title @param {string} item */
    const menu = async (title, item) => {
        pick = item;
        await find(copy(title), (node) => node.type === "frame").props.onContextMenu({ x: 0, y: 0 });
        await flush();
    };
    const before = order();
    // Read and left, then marked unread and read again.
    const apple = "Add Apple Pay to checkout";
    find(copy(apple), (node) => node.type === "frame").props.onPress();
    pressRow(host, "Retry failed payment webhooks");
    await flush();
    assert.ok(find(copy(apple), (node) => node.type === "progressCircle"), "it's leaving");
    await menu(apple, "Mark as unread");
    await menu(apple, "Mark as read");
    assert.deepEqual(order(), before.filter((name) => name !== apple));
    // The one you're reading, marked unread and read again.
    const ci = "Move CI to GitHub Actions";
    find(copy(ci), (node) => node.type === "frame").props.onPress();
    await flush();
    assert.ok(copy(ci), "kept while you read it");
    await menu(ci, "Mark as unread");
    await menu(ci, "Mark as read");
    assert.deepEqual(order(), before.filter((name) => name !== apple && name !== ci));
    pressRow(host, "Retry failed payment webhooks");
    await flush();
    assert.ok(!copy(ci), "and leaving it doesn't bring it back");
});

test("a session you leave while something goes on in it shows no wheel", async (t) => {
    const start = Date.now();
    let clock = start;
    t.mock.method(Date, "now", () => clock);
    const host = load({ demo: "unread" });
    await flush();
    const title = "Fix rounding in invoice totals";
    const copy = () => unreadRows(host.section().rows).find((row) => texts(row)[0] === title);
    find(copy(), (item) => item.type === "frame").props.onPress();
    pressRow(host, "Retry failed payment webhooks");
    await flush();
    assert.ok(find(copy(), (item) => item.type === "loader"), "it runs");
    assert.ok(!find(copy(), (item) => item.type === "progressCircle"));
    clock = start + 600000;
    await flush();
    assert.ok(copy(), "it stays while it runs");
});

test("the leaving scene shows sessions read and left a while ago at the bottom of the Unread group, their wheels part drained", async () => {
    const host = load({ demo: "leaving" });
    await flush();
    const rows = unreadRows(host.section().rows);
    /** @param {string} title */
    const wheel = (title) => find(rows.find((row) => texts(row)[0] === title), (item) => item.type === "progressCircle");
    assert.ok(Math.abs(wheel("Regex for UK postcodes").props.percentage - 80) < 1);
    assert.ok(Math.abs(wheel("Review PR: parser test coverage").props.percentage - 40) < 1);
    // They come last, below the unread ones, newest first.
    assert.deepEqual(
        rows.slice(-2).map((row) => texts(row)[0]),
        ["Regex for UK postcodes", "Review PR: parser test coverage"],
    );
});

test("a waiting session's mark is a filled question mark, as big as the count in a group's count place", async () => {
    const host = load({ demo: "questions" });
    await flush();
    const { rows } = host.section();
    /** @param {string} title */
    const mark = (title) =>
        find(rows[lines(rows).findIndex((line) => line.startsWith(title))], (item) => item.props && item.props.label === "Waiting for your answer");
    // Acme Store is collapsed, holding a session that waits for your answer.
    for (const [title, size] of /** @type {const} */ ([["Acme Store", 18], ["Release quickparse 1.0", 14]])) {
        const circle = mark(title);
        assert.deepEqual([circle.props.w, circle.props.h, circle.props.radius], [size, size, size / 2], title);
        assert.equal(circle.props.fill, "status-warning");
        assert.equal(circle.children[0].content, "?");
        assert.equal(circle.children[0].props.color, "text-on-accent");
    }
});

test("a session waiting for a permission prompt's answer shows the question mark, not the spinner, until it's answered", async () => {
    const server = liveServer();
    const host = load({ services: server.services });
    await flush();
    /** The mark in the row whose line starts with the session's title. */
    const mark = () => {
        const { rows } = host.section();
        const row = rows[lines(rows).findIndex((line) => line.startsWith("Fix the login bug"))];
        return find(row, (item) => item.props && (item.props.label === "Waiting for your answer" || item.props.label === "Working"));
    };
    const label = () => mark() && mark().props.label;

    server.events["session."].Fire({ type: "session.execution.started", data: { sessionID: "ses_1" }, serverId: "local" });
    await flush();
    assert.equal(label(), "Working");

    const asked = { id: "per_1", sessionID: "ses_1", action: "session_groups_move", resources: ["Work/Client"], message: 'Move "Fix the login bug" to Work / Client.' };
    server.events["permission."].Fire({ type: "permission.asked", data: asked, serverId: "local" });
    await flush();
    assert.equal(label(), "Waiting for your answer");

    // Another session's answer changes nothing here.
    server.events["permission."].Fire({ type: "permission.replied", data: { sessionID: "ses_1", requestID: "per_2", reply: "once" }, serverId: "local" });
    await flush();
    assert.equal(label(), "Waiting for your answer");

    server.events["permission."].Fire({ type: "permission.replied", data: { sessionID: "ses_1", requestID: "per_1", reply: "once" }, serverId: "local" });
    await flush();
    assert.equal(label(), "Working");
});

test("a permission prompt that was waiting before the window connected shows the question mark too", async () => {
    const server = liveServer();
    server.active.ses_1 = { type: "running" };
    server.permissions.ses_1 = [{ id: "per_1", sessionID: "ses_1", action: "shell", resources: ["rm -rf build"] }];
    const host = load({ services: server.services });
    await flush();
    await flush();
    const { rows } = host.section();
    const row = rows[lines(rows).findIndex((line) => line.startsWith("Fix the login bug"))];
    assert.ok(find(row, (item) => item.props && item.props.label === "Waiting for your answer"));
    assert.ok(server.requests.some((request) => request.method === "GET" && request.path === "/api/session/ses_1/permission"));
});

/**
 * A menu service that records each menu it opens and picks the item titled `pick.title`, or the one `pick.path` names
 * through submenus, such as `["Sort groups by", "Recent activity"]`.
 * @returns {{ Menu: any, pick: { title?: string, path?: string[] }, opened: () => any }}
 */
function menus() {
    /** @type {any} */
    let last;
    /** @type {{ title?: string, path?: string[] }} */
    const pick = {};
    const Menu = {
        OpenAsync: async (/** @type {any} */ spec) => {
            last = spec;
            let items = spec.items;
            /** @type {any} */
            let item;
            for (const title of pick.path || [pick.title]) {
                item = items.find((/** @type {any} */ entry) => entry.title === title);
                items = item ? item.children || [] : [];
            }
            return item ? item.id : null;
        },
    };
    return { Menu, pick, opened: () => last };
}

/** A store whose prefs start as `value`. @param {any} value */
function storeWith(value) {
    let saved = value;
    const Changed = signal();
    return {
        Store: {
            Value: (/** @type {string} */ name, /** @type {any} */ initial) => ({
                Get: () => (name === "prefs" ? saved : initial),
                Set: (/** @type {any} */ next) => {
                    saved = JSON.parse(JSON.stringify(next));
                    Changed.Fire(next);
                },
                Version: () => Changed.Version(),
                Changed,
            }),
        },
        saved: () => saved,
    };
}

const moreButton = (/** @type {any} */ host) => find(host.section().root, (item) => item.type === "iconButton" && item.props.key === "sg-more");
const updateDot = (/** @type {any} */ host) => find(host.section().root, (item) => item.props && item.props.key === "sg-more-dot");

test("a new version of the plugin puts Update Session groups on top of the ⋮ menu, with a dot on the button until the menu opens", async () => {
    const plugin = { target: "opencode-desktop-session-groups@latest", version: "0.10.1", latest: "0.11.0" };
    const server = liveServer({}, { plugin });
    const menu = menus();
    const host = load({ services: Object.assign({ Menu: menu.Menu }, server.services) });
    await flush();
    // The server is asked about the install its config names.
    const check = server.requests.find((request) => request.path === "/api/plugin/check");
    assert.deepEqual(check && check.body, { target: "opencode-desktop-session-groups@latest" });
    const dot = updateDot(host);
    assert.ok(dot, "the dot shows");
    assert.equal(dot.props.fill, "accent");
    assert.equal(moreButton(host).props.label, "More: a new version of Session groups is out");
    /** @param {string} [title] */
    const open = async (title) => {
        menu.pick.title = title;
        await moreButton(host).props.onPress();
        await flush();
        return menu.opened().items;
    };
    const items = await open();
    assert.deepEqual(
        items.map((/** @type {any} */ item) => item.title || item.kind),
        ["Update Session groups", "separator", "Show Unread", "separator", "Sort groups by", "separator", "Sync animations", "Refresh", "separator", "Settings…"],
    );
    assert.deepEqual([items[0].icon, items[0].detail], ["arrow-down-to-line", "0.11.0"]);
    // Seen, the dot goes, and stays gone for this version.
    assert.ok(!updateDot(host), "opening the menu takes the dot away");
    assert.equal(host.store.get("prefs").seenUpdate, "0.11.0");
    await flush();
    assert.ok(!updateDot(host));
    // Picking it installs the update as the config names the plugin, and says so once the new version shows.
    await open("Update Session groups");
    await flush();
    const update = server.requests.find((request) => request.path === "/api/plugin/update");
    assert.deepEqual(update && update.body, { targets: ["opencode-desktop-session-groups@latest"] });
    assert.ok(host.toasts.some((toast) => toast.variant === "loading" && toast.title === "Updating Session groups…"));
    const done = host.toasts.filter((toast) => toast.variant === "success");
    assert.equal(done.length, 1);
    assert.equal(done[0].title, "Updated Session groups to 0.11.0");
    assert.deepEqual(done[0].actions.map((/** @type {any} */ action) => action.label), ["What's new"]);
    assert.equal(done[0].actions[0].openUrl, "https://github.com/achekulaev/opencode-desktop-session-groups/releases");
    assert.ok(!("description" in done[0]), "it updates itself already");
    assert.equal(host.store.get("prefs").pendingUpdate, null);
    // Once it's in, the menu has no update.
    assert.equal((await open())[0].title, "Show Unread");
});

test("a newer version than the one seen brings the dot back", async () => {
    const plugin = { target: "opencode-desktop-session-groups@latest", version: "0.10.1", latest: "0.11.0" };
    const server = liveServer({}, { plugin });
    const host = load({ services: Object.assign({ Menu: menus().Menu }, server.services) });
    await flush();
    await moreButton(host).props.onPress();
    await flush();
    assert.ok(!updateDot(host));
    plugin.latest = "0.11.1";
    server.events["plugin."].Fire({ type: "plugin.updated", data: {}, serverId: "local" });
    await flush();
    assert.ok(updateDot(host), "0.11.1 wasn't seen yet");
});

test("a local copy of the plugin gets no update, and a server that can't say shows none", async () => {
    for (const plugin of [{ local: true }, undefined]) {
        const server = liveServer({}, { plugin });
        const menu = menus();
        const host = load({ services: Object.assign({ Menu: menu.Menu }, server.services) });
        await flush();
        assert.ok(!updateDot(host));
        assert.ok(!server.requests.some((request) => request.path === "/api/plugin/check"), "npm isn't asked about a local copy");
        await moreButton(host).props.onPress();
        await flush();
        assert.equal(menu.opened().items[0].title, "Show Unread");
    }
});

test("an update that fails says why, and the item can be picked again", async () => {
    const plugin = { target: "opencode-desktop-session-groups@latest", version: "0.10.1", latest: "0.11.0", fail: "npm is down" };
    const server = liveServer({}, { plugin });
    const menu = menus();
    const host = load({ services: Object.assign({ Menu: menu.Menu }, server.services) });
    await flush();
    menu.pick.title = "Update Session groups";
    await moreButton(host).props.onPress();
    await flush();
    const failed = host.toasts.find((toast) => toast.variant === "error");
    assert.deepEqual(failed && [failed.title, failed.description], ["Could not update Session groups", "npm is down"]);
    assert.equal(host.store.get("prefs").pendingUpdate, null);
    menu.pick.title = undefined;
    await moreButton(host).props.onPress();
    await flush();
    assert.deepEqual([menu.opened().items[0].title, menu.opened().items[0].enabled], ["Update Session groups", undefined]);
});

test("the copy of the plugin that loads after an update says it's done, once, and how to have it update itself", async () => {
    // Installed by its bare name, which stays on the version it installed.
    const plugin = { target: "opencode-desktop-session-groups", version: "0.11.0", latest: "0.11.0" };
    const server = liveServer({}, { plugin });
    const store = storeWith({ pendingUpdate: { from: "0.10.1", at: Date.now() - 60000 } });
    const host = load({ services: Object.assign({ Store: store.Store }, server.services) });
    await flush();
    server.events["plugin."].Fire({ type: "plugin.updated", data: {}, serverId: "local" });
    await flush();
    const done = host.toasts.filter((toast) => toast.variant === "success");
    assert.equal(done.length, 1);
    assert.equal(done[0].title, "Updated Session groups to 0.11.0");
    assert.match(done[0].description, /@latest/);
    assert.deepEqual(done[0].actions.map((/** @type {any} */ action) => action.label), ["What's new", "Updates in the README"]);
    assert.equal(done[0].actions[1].openUrl, "https://github.com/achekulaev/opencode-desktop-session-groups#updates");
    assert.equal(store.saved().pendingUpdate, null);
    // One that's long past, or didn't take, is dropped without a word.
    for (const pending of [{ from: "0.10.1", at: Date.now() - 3 * 3600000 }, { from: "0.11.0", at: Date.now() }]) {
        const later = storeWith({ pendingUpdate: pending });
        const again = load({ services: Object.assign({ Store: later.Store }, liveServer({}, { plugin }).services) });
        await flush();
        assert.equal(again.toasts.length, 0);
        assert.equal(later.saved().pendingUpdate, null);
    }
});

test("another server's menu offers its own update, which says where it went", async () => {
    const menu = menus();
    const host = load({ demo: "updates", services: { Menu: menu.Menu } });
    await flush();
    assert.ok(updateDot(host), "This Mac has an update too");
    const row = () => {
        const { rows } = host.section();
        return rows[lines(rows).findIndex((line) => line.startsWith("Linux dev box"))];
    };
    assert.match(find(row(), (item) => item.type === "frame").props.help, /A new version of Session groups is out/);
    find(row(), (item) => item.type === "frame").props.onHover({ entered: true });
    const button = () => find(row(), (item) => item.type === "iconButton");
    await button().props.onPress();
    await flush();
    const items = menu.opened().items;
    assert.deepEqual(
        items.map((/** @type {any} */ item) => item.title || item.kind),
        ["New session", "New group…", "separator", "Update Session groups"],
    );
    assert.equal(items[3].detail, "1.3.0");
    // Opening a server's menu leaves the ⋮ button's dot, which is about This Mac.
    assert.ok(updateDot(host));
    menu.pick.title = "Update Session groups";
    await button().props.onPress();
    await flush();
    assert.ok(host.toasts.some((toast) => toast.variant === "loading" && toast.title === "Updating Session groups on Linux dev box…"));
    const done = host.toasts.find((toast) => toast.variant === "success");
    assert.equal(done && done.title, "Updated Session groups on Linux dev box to 1.3.0");
    menu.pick.title = undefined;
    await button().props.onPress();
    await flush();
    assert.ok(!menu.opened().items.some((/** @type {any} */ item) => item.title === "Update Session groups"), "it's in");
});

/** The ⋮ menu's Sort groups by. @param {any} items */
const sortItem = (items) => items.find((/** @type {any} */ item) => item.title === "Sort groups by");

/** Its submenu as it showed: each order's title, and whether it's ticked, or a separator. @param {any} items */
const sortChoices = (items) =>
    sortItem(items).children.map((/** @type {any} */ entry) => (entry.kind === "separator" ? "separator" : [entry.title, !!entry.checked]));

/** The Unread group, the groups and Ungrouped, in the order the list shows them, by path. @param {any} host */
const groupOrder = (host) =>
    host
        .section()
        .rows.map((/** @type {any} */ row) => row.props.key)
        .filter((/** @type {string} */ key) => /^(g\n[^\n]+\n|u\n[^\n]+$|r\n[^\n]+$)/.test(key))
        .map((/** @type {string} */ key) => (key.startsWith("u\n") ? "Ungrouped" : key.startsWith("r\n") ? "Unread" : key.split("\n")[2]));

test("Sort groups by in the ⋮ menu lists groups in the order picked, with a tick by it, which stays when the app opens again", async () => {
    const server = liveServer();
    /** @type {string[]} */
    const rpcs = [];
    const rpc = server.services.Server.RpcAsync;
    server.services.Server.RpcAsync = async (/** @type {string} */ id, /** @type {string} */ method, /** @type {any} */ input) => {
        rpcs.push(method);
        return rpc(id, method, input);
    };
    // Saved before groups could be sorted: they're by name, A to Z.
    const store = storeWith({ collapsed: [], unread: [] });
    const start = async () => {
        const menu = menus();
        const host = load({ services: Object.assign({ Menu: menu.Menu, Store: store.Store }, server.services) });
        await flush();
        /** Opens the ⋮ menu, picking the item `path` names, and gives the menu's items. @param {string[]} path */
        const open = async (...path) => {
            menu.pick.path = path;
            await moreButton(host).props.onPress();
            await flush();
            return menu.opened().items;
        };
        return { host, open };
    };
    let { host, open } = await start();
    assert.deepEqual(groupOrder(host), ["Empty", "Work", "Ungrouped"]);
    let items = await open();
    const item = sortItem(items);
    assert.equal(item.icon, "chevron-grabber-vertical");
    // Desktop 2.6.7 draws no detail on an item with a submenu, so the title doesn't say which order is picked.
    assert.ok(!("detail" in item));
    assert.deepEqual(sortChoices(items), [
        ["Name (A–Z)", true],
        ["Name (Z–A)", false],
        ["Recent activity", false],
        ["Oldest activity", false],
        "separator",
        ["Manual (new on top)", false],
        ["Manual (new at bottom)", false],
    ]);
    await open("Sort groups by", "Name (Z–A)");
    assert.deepEqual(groupOrder(host), ["Work", "Empty", "Ungrouped"]);
    items = await open();
    assert.deepEqual(sortChoices(items).filter((choice) => choice[1] === true), [["Name (Z–A)", true]]);
    assert.equal(store.saved().groupSort, "name-za");
    // The app opens again with the saved prefs.
    ({ host, open } = await start());
    assert.deepEqual(groupOrder(host), ["Work", "Empty", "Ungrouped"]);
    assert.deepEqual(sortChoices(await open()).filter((choice) => choice[1] === true), [["Name (Z–A)", true]]);
    // Nothing on the server changes: no session moves, and the plugin's server part is only read from.
    assert.ok(!server.requests.some((request) => request.method === "PATCH"));
    assert.deepEqual(Array.from(new Set(rpcs)), ["list"]);
});

test("the order groups are listed in is saved, by name A to Z unless picked otherwise", () => {
    const { normalize } = require("../gui/prefs.js");
    assert.equal(normalize({}).groupSort, "name-az");
    assert.equal(normalize({ collapsed: [], unread: [] }).groupSort, "name-az");
    for (const sort of ["name-za", "recent", "oldest", "manual-top", "manual-bottom"]) assert.equal(normalize({ groupSort: sort }).groupSort, sort);
    assert.equal(normalize({ groupSort: "newest" }).groupSort, "name-az");
    // Saved before groups could be ordered by hand: there's no manual order yet, on any server.
    assert.deepEqual(normalize({ servers: { remote: { collapsed: ["A"], unread: [] } } }).servers.remote.arranged, []);
    assert.deepEqual(normalize({}).arranged, []);
});

test("by Recent activity a group moves up as soon as a session in it does something, and stays above finished ones while it runs", async (t) => {
    let clock = Date.now();
    t.mock.method(Date, "now", () => clock);
    const server = liveServer({
        ses_3: {
            id: "ses_3",
            title: "Plan the offsite",
            time: { created: clock - 90000, busy: clock - 80000, idle: clock - 70000, viewed: clock - 70000 },
            metadata: { "session-groups": { group: "Home" } },
            location: { directory: "/Users/me" },
            tokens: { input: 10, output: 10 },
        },
        // The newest of all, but archived: the active list doesn't show it, so it doesn't count for Empty.
        ses_4: {
            id: "ses_4",
            title: "Old notes",
            time: { created: clock - 2000, busy: clock - 1500, idle: clock - 1000, viewed: clock - 1000, archived: clock - 500 },
            metadata: { "session-groups": { group: "Empty" } },
            location: { directory: "/Users/me" },
            tokens: { input: 10, output: 10 },
        },
    });
    const store = storeWith({ groupSort: "recent", showUnread: true });
    const host = load({ services: Object.assign({ Store: store.Store }, server.services) });
    await flush();
    /** @param {string} type @param {string} id */
    const fire = async (type, id) => {
        clock += 1000;
        server.events["session."].Fire({ type, data: { sessionID: id }, serverId: "local" });
        await flush();
    };
    // Explore the code, in Ungrouped, is unread and newer than any group's session: Unread stays on top, and Ungrouped
    // at the bottom.
    assert.deepEqual(groupOrder(host), ["Unread", "Work", "Home", "Empty", "Ungrouped"]);
    await fire("session.execution.started", "ses_3");
    assert.deepEqual(groupOrder(host), ["Unread", "Home", "Work", "Empty", "Ungrouped"], "it moves up as it starts");
    await fire("session.execution.started", "ses_1");
    assert.deepEqual(groupOrder(host), ["Unread", "Work", "Home", "Empty", "Ungrouped"], "both run: the newest first");
    await fire("session.execution.succeeded", "ses_1");
    assert.deepEqual(groupOrder(host), ["Unread", "Home", "Work", "Empty", "Ungrouped"], "a running group stays above a finished one");
    await fire("session.execution.succeeded", "ses_3");
    assert.deepEqual(groupOrder(host), ["Unread", "Home", "Work", "Empty", "Ungrouped"], "then by when it finished");
    await fire("session.execution.started", "ses_1");
    assert.deepEqual(groupOrder(host), ["Unread", "Work", "Home", "Empty", "Ungrouped"]);
    // Old notes is there, in the Archive view.
    archiveButton(host).props.onPress();
    assert.ok(lines(host.section().rows).some((line) => line.startsWith("Old notes")));
});

test("the sort scene lists groups by Recent activity, subgroups too, with the empty group last", async () => {
    const host = load({ demo: "sort" });
    await flush();
    const order = groupOrder(host).map((path) => path.split("/").pop());
    assert.deepEqual(order, ["Research", "Acme Store", "Mobile app", "Checkout", "Open source", "Ideas", "Ungrouped"]);
});

/** The row of the group at `path`, as `groupOrder` names it. @param {any} host @param {string} path */
const groupRowOf = (host, path) => host.section().rows.find((/** @type {any} */ row) => /^g\n[^\n]+\n/.test(row.props.key) && row.props.key.split("\n")[2] === path);

/** The folder icon a group's row shows. @param {any} host @param {string} path */
const folderOf = (host, path) => find(groupRowOf(host, path), (item) => item.type === "icon").content;

/** Opens the group's menu with a right-click, picking the item titled `pick` from it, and gives its items. @param {any} host @param {any} menu @param {string} path @param {string} [pick] */
async function groupMenuOf(host, menu, path, pick) {
    menu.pick.path = undefined;
    menu.pick.title = pick;
    await find(groupRowOf(host, path), (item) => item.type === "frame").props.onContextMenu({ x: 0, y: 0 });
    await flush();
    return menu.opened().items;
}

test("the overview scene pins Open source: it's first under the Unread group, its folder with a pin, and its tooltip says so", async () => {
    const host = load({ demo: "overview" });
    await flush();
    assert.deepEqual(groupOrder(host), ["Unread", "Open source", "Acme Store", "Acme Store/Checkout", "Acme Store/Mobile app", "Research", "Ungrouped"]);
    // Collapsed, it's the plugin's closed folder with a pin; the others keep the app's folder, or the plugin's open one.
    assert.equal(folderOf(host, "Open source"), "session-groups:folder-pinned");
    assert.equal(folderOf(host, "Research"), "folder");
    assert.equal(folderOf(host, "Acme Store"), "session-groups:folder-open");
    assert.match(find(groupRowOf(host, "Open source"), (item) => item.type === "frame").props.help, /^Open source\nPinned\n/);
    assert.doesNotMatch(find(groupRowOf(host, "Research"), (item) => item.type === "frame").props.help, /Pinned/);
    // Open, its folder is open, with the pin still.
    find(groupRowOf(host, "Open source"), (item) => item.type === "frame").props.onPress();
    assert.equal(folderOf(host, "Open source"), "session-groups:folder-open-pinned");
});

test("Pin group in a group's menu, after Edit group…, puts it first in its own list whatever the sort, and Unpin group takes it out", async () => {
    const menu = menus();
    const host = load({ demo: "overview", services: { Menu: menu.Menu } });
    await flush();
    let items = await groupMenuOf(host, menu, "Research");
    assert.deepEqual(
        items.map((/** @type {any} */ item) => item.title || item.kind),
        ["New session", "separator", "New subgroup…", "Edit group…", "Pin group", "separator", "Archive group", "Delete group…"],
    );
    assert.equal(items[4].icon, "session-groups:pin");
    await groupMenuOf(host, menu, "Research", "Pin group");
    assert.equal(folderOf(host, "Research"), "session-groups:folder-pinned");
    // Pinned groups are in the sort's order among themselves: by name, Open source and then Research.
    assert.deepEqual(groupOrder(host), ["Unread", "Open source", "Research", "Acme Store", "Acme Store/Checkout", "Acme Store/Mobile app", "Ungrouped"]);
    // A pinned subgroup goes first in its group, and its group stays where it was.
    await groupMenuOf(host, menu, "Acme Store/Mobile app", "Pin group");
    assert.deepEqual(groupOrder(host), ["Unread", "Open source", "Research", "Acme Store", "Acme Store/Mobile app", "Acme Store/Checkout", "Ungrouped"]);
    menu.pick.path = ["Sort groups by", "Name (Z–A)"];
    await moreButton(host).props.onPress();
    await flush();
    assert.deepEqual(groupOrder(host), ["Unread", "Research", "Open source", "Acme Store", "Acme Store/Mobile app", "Acme Store/Checkout", "Ungrouped"]);
    items = await groupMenuOf(host, menu, "Open source");
    const unpin = items.find((/** @type {any} */ item) => item.title === "Unpin group");
    assert.equal(unpin.icon, "session-groups:pin-slash");
    assert.ok(!items.some((/** @type {any} */ item) => item.title === "Pin group"));
    await groupMenuOf(host, menu, "Open source", "Unpin group");
    assert.equal(folderOf(host, "Open source"), "folder");
    assert.deepEqual(groupOrder(host), ["Unread", "Research", "Open source", "Acme Store", "Acme Store/Mobile app", "Acme Store/Checkout", "Ungrouped"]);
    await groupMenuOf(host, menu, "Research", "Unpin group");
    assert.deepEqual(groupOrder(host), ["Unread", "Research", "Open source", "Acme Store", "Acme Store/Mobile app", "Acme Store/Checkout", "Ungrouped"]);
    menu.pick.path = ["Sort groups by", "Name (A–Z)"];
    await moreButton(host).props.onPress();
    await flush();
    assert.deepEqual(groupOrder(host), ["Unread", "Acme Store", "Acme Store/Mobile app", "Acme Store/Checkout", "Open source", "Research", "Ungrouped"]);
});

/** Fills in the group dialog's name and presses its button. @param {any} host @param {string} name */
async function submitGroupDialog(host, name) {
    const dialog = () => host.dialogs[0].render(host.view);
    find(dialog(), (item) => item.type === "field" && item.props.key === "name-field").props.editor.SetText(name);
    await find(dialog(), (item) => item.props && item.props.key === "group-dialog-submit").props.onPress();
    await flush();
}

test("a pinned group stays pinned when it's renamed, and its pin goes with it when it's deleted", async () => {
    const menu = menus();
    const host = load({ demo: "overview", services: { Menu: menu.Menu } });
    await flush();
    await groupMenuOf(host, menu, "Open source", "Edit group…");
    await submitGroupDialog(host, "Libraries");
    assert.equal(groupRowOf(host, "Open source"), undefined);
    assert.equal(groupOrder(host)[1], "Libraries");
    assert.equal(folderOf(host, "Libraries"), "session-groups:folder-pinned");
    await groupMenuOf(host, menu, "Libraries", "Delete group…");
    assert.equal(groupRowOf(host, "Libraries"), undefined);
    // A new group by its name isn't pinned.
    await find(host.section().root, (item) => item.props && item.props.key === "sg-new-group").props.onPress();
    await flush();
    await submitGroupDialog(host, "Libraries");
    assert.equal(folderOf(host, "Libraries"), "session-groups:folder-open");
    assert.deepEqual(groupOrder(host).slice(0, 5), ["Unread", "Acme Store", "Acme Store/Checkout", "Acme Store/Mobile app", "Libraries"]);
});

test("pins are saved for each server, and stay when the app opens again", async () => {
    const server = liveServer();
    // Saved before groups could be pinned: none is.
    const store = storeWith({ collapsed: [], unread: [] });
    const start = async () => {
        const menu = menus();
        const host = load({ services: Object.assign({ Menu: menu.Menu, Store: store.Store }, server.services) });
        await flush();
        return { host, menu };
    };
    let { host, menu } = await start();
    assert.deepEqual(groupOrder(host), ["Empty", "Work", "Ungrouped"]);
    await groupMenuOf(host, menu, "Work", "Pin group");
    assert.deepEqual(groupOrder(host), ["Work", "Empty", "Ungrouped"]);
    assert.deepEqual(store.saved().pinned, ["Work"]);
    ({ host, menu } = await start());
    assert.deepEqual(groupOrder(host), ["Work", "Empty", "Ungrouped"]);
    assert.equal(folderOf(host, "Work"), "session-groups:folder-open-pinned");
    assert.ok(!server.requests.some((request) => request.method === "PATCH"), "nothing on the server changes");

    const { normalize, createMemoryPrefs, serverPrefs } = require("../gui/prefs.js");
    assert.deepEqual(normalize({ servers: { remote: { collapsed: ["A"], unread: [] } } }).servers.remote.pinned, []);
    // Another server's pins are its own, and its entry goes once it holds nothing.
    const prefs = createMemoryPrefs(normalize({}), () => {});
    const remote = serverPrefs(prefs, "remote", false);
    remote.update((/** @type {any} */ draft) => draft.pinned.push("Work"));
    assert.deepEqual(prefs.get().pinned, []);
    assert.deepEqual(remote.pinned(), ["Work"]);
    remote.update((/** @type {any} */ draft) => draft.pinned.splice(0, 1));
    assert.ok(!("remote" in prefs.get().servers));
});

/** Picks the order titled `title` in the ⋮ menu's Sort groups by. @param {any} host @param {any} menu @param {string} title */
async function pickSort(host, menu, title) {
    menu.pick.title = undefined;
    menu.pick.path = ["Sort groups by", title];
    await moreButton(host).props.onPress();
    await flush();
}

/** The group's drag handle as hovering its row shows it, or undefined. @param {any} host @param {string} path */
function groupHandle(host, path) {
    const frame = () => find(groupRowOf(host, path), (item) => item.type === "frame");
    frame().props.onHover({ entered: true });
    const handle = find(groupRowOf(host, path), (item) => item.type === "dragItem");
    frame().props.onHover({ entered: false });
    return handle;
}

/**
 * Drags the group at `from` by its handle onto the row of the group at `to`, or of Ungrouped, as the app reports it.
 * @param {any} host @param {string} from @param {string} to @param {"before" | "inside" | "after"} placement
 */
async function dragGroup(host, from, to, placement) {
    const frame = () => find(groupRowOf(host, from), (item) => item.type === "frame");
    frame().props.onHover({ entered: true });
    const handle = find(groupRowOf(host, from), (item) => item.type === "dragItem");
    handle.props.onDragStart({ data: handle.props.data, group: handle.props.group });
    frame().props.onHover({ entered: false });
    const row =
        to === "Ungrouped" ? host.section().rows.find((/** @type {any} */ item) => item.props.key.startsWith("u\n")) : groupRowOf(host, to);
    const zone = find(row, (item) => item.type === "dropZone");
    assert.equal(zone.props.group, handle.props.group);
    assert.ok(!zone.props.disabled, `${to} takes ${from}`);
    zone.props.onDrop({ data: handle.props.data, group: handle.props.group, placement });
    await flush();
}

/**
 * The groups and Ungrouped, as `groupOrder` names them, whose rows take the group at `path` while it's dragged.
 * @param {any} host @param {string} path
 */
function takers(host, path) {
    const frame = () => find(groupRowOf(host, path), (item) => item.type === "frame");
    frame().props.onHover({ entered: true });
    const handle = find(groupRowOf(host, path), (item) => item.type === "dragItem");
    handle.props.onDragStart({ data: handle.props.data, group: handle.props.group });
    frame().props.onHover({ entered: false });
    const rows = host.section().rows.filter((/** @type {any} */ row) => /^(g\n[^\n]+\n|u\n[^\n]+$)/.test(row.props.key));
    const taking = rows
        .filter((/** @type {any} */ row) => !find(row, (item) => item.type === "dropZone").props.disabled)
        .map((/** @type {any} */ row) => (row.props.key.startsWith("u\n") ? "Ungrouped" : row.props.key.split("\n")[2]));
    handle.props.onDragEnd({ data: handle.props.data, group: handle.props.group, cancelled: true });
    const after = host.section().rows.filter((/** @type {any} */ row) => /^(g\n[^\n]+\n|u\n[^\n]+$)/.test(row.props.key));
    assert.ok(after.every((/** @type {any} */ row) => !find(row, (item) => item.type === "dropZone").props.disabled), "once it ends, every row takes drops");
    return taking;
}

test("a manual order starts as the list shows the groups, and a group's handle drags it within its own list", async () => {
    const menu = menus();
    const host = load({ demo: "overview", services: { Menu: menu.Menu } });
    await flush();
    await pickSort(host, menu, "Name (Z–A)");
    const shown = ["Unread", "Open source", "Research", "Acme Store", "Acme Store/Mobile app", "Acme Store/Checkout", "Ungrouped"];
    assert.deepEqual(groupOrder(host), shown);
    assert.equal(groupHandle(host, "Research"), undefined, "sorted by name or activity, groups have no handle");
    await pickSort(host, menu, "Manual (new on top)");
    assert.deepEqual(groupOrder(host), shown);
    const handle = groupHandle(host, "Research");
    assert.equal(handle.props.data, "group\nResearch");
    assert.equal(handle.props.help, "Drag to reorder");
    await dragGroup(host, "Research", "Acme Store", "after");
    assert.deepEqual(groupOrder(host), ["Unread", "Open source", "Acme Store", "Acme Store/Mobile app", "Acme Store/Checkout", "Research", "Ungrouped"]);
    // A subgroup moves in its own group.
    await dragGroup(host, "Acme Store/Checkout", "Acme Store/Mobile app", "before");
    const moved = ["Unread", "Open source", "Acme Store", "Acme Store/Checkout", "Acme Store/Mobile app", "Research", "Ungrouped"];
    assert.deepEqual(groupOrder(host), moved);
    // While a group is dragged, only the rows a drop moves it on take it: the groups in its own list that are pinned
    // when it is, or not when it isn't, and Ungrouped for a top-level group that isn't pinned.
    assert.deepEqual(takers(host, "Research"), ["Acme Store", "Research", "Ungrouped"]);
    assert.deepEqual(takers(host, "Open source"), ["Open source"]);
    assert.deepEqual(takers(host, "Acme Store/Checkout"), ["Acme Store/Checkout", "Acme Store/Mobile app"]);
    // A session dragged is taken by every group, and Ungrouped.
    const at = lines(host.section().rows).findIndex((line) => line.startsWith("Weekly dependency updates"));
    find(host.section().rows[at], (item) => item.type === "frame").props.onHover({ entered: true });
    const session = find(host.section().rows[at], (item) => item.type === "dragItem");
    session.props.onDragStart({ data: session.props.data, group: session.props.group });
    const zones = host.section().rows.map((/** @type {any} */ row) => find(row, (item) => item.type === "dropZone")).filter(Boolean);
    assert.equal(zones.length, 6);
    assert.ok(zones.every((/** @type {any} */ zone) => !zone.props.disabled));
    session.props.onDragEnd({ data: session.props.data, group: session.props.group, cancelled: true });
    // Onto Ungrouped, a group goes last.
    await dragGroup(host, "Acme Store", "Ungrouped", "before");
    assert.deepEqual(groupOrder(host), ["Unread", "Open source", "Research", "Acme Store", "Acme Store/Checkout", "Acme Store/Mobile app", "Ungrouped"]);
    await dragGroup(host, "Research", "Ungrouped", "before");
    assert.deepEqual(groupOrder(host), moved);
    // Another sort, then a manual order again: the order made by hand comes back.
    await pickSort(host, menu, "Name (Z–A)");
    assert.deepEqual(groupOrder(host), shown);
    await pickSort(host, menu, "Manual (new at bottom)");
    assert.deepEqual(groupOrder(host), moved);
    // The Archive view and search results show part of a list: no handles there.
    archiveButton(host).props.onPress();
    assert.ok(groupRowOf(host, "Acme Store"));
    assert.equal(groupHandle(host, "Acme Store"), undefined);
    archiveButton(host).props.onPress();
    find(host.section().root, (item) => item.type === "field").props.editor.SetText("acme");
    assert.equal(groupHandle(host, "Acme Store/Checkout"), undefined);
});

test("in a manual order new groups come at its top or bottom, and a group pinned or unpinned moves as little as it can", async () => {
    const menu = menus();
    const host = load({ demo: "overview", services: { Menu: menu.Menu } });
    await flush();
    await pickSort(host, menu, "Manual (new on top)");
    const newGroup = async (/** @type {string} */ name) => {
        await find(host.section().root, (item) => item.props && item.props.key === "sg-new-group").props.onPress();
        await flush();
        await submitGroupDialog(host, name);
    };
    const rest = ["Acme Store", "Acme Store/Checkout", "Acme Store/Mobile app", "Research"];
    // New on top, under the pinned ones, the newest first: it keeps the place it was shown in.
    await newGroup("Alpha");
    assert.deepEqual(groupOrder(host), ["Unread", "Open source", "Alpha", ...rest, "Ungrouped"]);
    await flush();
    await newGroup("Beta");
    assert.deepEqual(groupOrder(host), ["Unread", "Open source", "Beta", "Alpha", ...rest, "Ungrouped"]);
    await flush();
    await pickSort(host, menu, "Manual (new at bottom)");
    await newGroup("Aardvark");
    assert.deepEqual(groupOrder(host), ["Unread", "Open source", "Beta", "Alpha", ...rest, "Aardvark", "Ungrouped"]);
    await flush();
    // Pinned, a group goes last of the pinned ones; unpinned, first of the others.
    await groupMenuOf(host, menu, "Research", "Pin group");
    const pinned = ["Unread", "Open source", "Research", "Beta", "Alpha", "Acme Store", "Acme Store/Checkout", "Acme Store/Mobile app", "Aardvark", "Ungrouped"];
    assert.deepEqual(groupOrder(host), pinned);
    await groupMenuOf(host, menu, "Open source", "Unpin group");
    assert.deepEqual(groupOrder(host), ["Unread", "Research", "Open source", ...pinned.slice(3)]);
    // Renamed, a group keeps its place. Deleted, it loses it: a new one by its name is new.
    await groupMenuOf(host, menu, "Beta", "Edit group…");
    await submitGroupDialog(host, "Gamma");
    assert.deepEqual(groupOrder(host).slice(0, 5), ["Unread", "Research", "Open source", "Gamma", "Alpha"]);
    await groupMenuOf(host, menu, "Gamma", "Delete group…");
    await newGroup("Gamma");
    assert.deepEqual(groupOrder(host).slice(-3), ["Aardvark", "Gamma", "Ungrouped"]);
});

test("a manual order is saved for each server, and stays when the app opens again", async () => {
    const server = liveServer();
    const store = storeWith({ collapsed: [], unread: [] });
    const start = async () => {
        const menu = menus();
        const host = load({ services: Object.assign({ Menu: menu.Menu, Store: store.Store }, server.services) });
        await flush();
        return { host, menu };
    };
    let { host, menu } = await start();
    await pickSort(host, menu, "Manual (new on top)");
    assert.deepEqual(groupOrder(host), ["Empty", "Work", "Ungrouped"]);
    assert.deepEqual(store.saved().arranged, ["Empty", "Work"]);
    await dragGroup(host, "Work", "Empty", "before");
    assert.deepEqual(groupOrder(host), ["Work", "Empty", "Ungrouped"]);
    assert.deepEqual(store.saved().arranged, ["Work", "Empty"]);
    ({ host, menu } = await start());
    assert.deepEqual(groupOrder(host), ["Work", "Empty", "Ungrouped"]);
    assert.ok(!server.requests.some((request) => request.method === "PATCH"), "nothing on the server changes");

    const { normalize, createMemoryPrefs, serverPrefs } = require("../gui/prefs.js");
    // Another server's order is its own, and its entry goes once it holds nothing.
    const prefs = createMemoryPrefs(normalize({}), () => {});
    const remote = serverPrefs(prefs, "remote", false);
    remote.update((/** @type {any} */ draft) => draft.arranged.push("Work"));
    assert.deepEqual(prefs.get().arranged, []);
    assert.deepEqual(remote.arranged(), ["Work"]);
    remote.update((/** @type {any} */ draft) => draft.arranged.splice(0, 1));
    assert.ok(!("remote" in prefs.get().servers));
});

/** Every `ui.settingsRow` and `ui.switch` on Settings › Session groups, and the lists' titles. @param {any} host */
function settingsPage(host) {
    const root = host.settingsPage();
    /** @type {any[]} */
    const out = [];
    /** @param {any} node */
    const walk = (node) => {
        if (!node || typeof node !== "object") return;
        out.push(node);
        (node.children || []).forEach(walk);
    };
    walk(root);
    return {
        root,
        lists: out.filter((node) => node.type === "settingsList").map((node) => node.props.title),
        rows: out.filter((node) => node.type === "settingsRow"),
        /** The switch in the row whose search id is `id`. @param {string} id */
        switchOf: (id) => {
            const row = out.find((node) => node.type === "settingsRow" && node.props.id === id);
            return row && row.children.find((/** @type {any} */ child) => child.type === "switch");
        },
        text: texts(root).join(" "),
    };
}

/**
 * A server part that turns its tools on and off, as `src/index.ts` does. `old` answers as one from 0.13.0 or earlier.
 * @param {ReturnType<typeof liveServer>} server @param {{ old?: boolean, fail?: string }} [options]
 */
function withToolOptions(server, options = {}) {
    const { AGENT_TOOLS } = require("../gui/tools.js");
    /** @type {Set<string>} */
    const off = new Set();
    /** False: agents have none of the tools. */
    const all = { on: true };
    /** @type {{ method: string, input: any }[]} */
    const calls = [];
    const answer = () =>
        ok({ output: { agentTools: all.on, tools: AGENT_TOOLS.map((/** @type {any} */ tool) => Object.assign({}, tool, { enabled: !off.has(tool.name) })) } });
    const rpc = server.services.Server.RpcAsync;
    server.services.Server.RpcAsync = async (/** @type {string} */ id, /** @type {string} */ method, /** @type {any} */ input) => {
        if (method !== "options" && method !== "configure") return rpc(id, method);
        calls.push({ method, input });
        if (options.old)
            return { ok: false, status: 404, json: { _tag: "RpcError", type: "rpc.method_not_found", message: `Unknown RPC method: session-groups.${method}` }, text: "" };
        if (method === "configure") {
            if (options.fail) return { ok: false, status: 500, json: { message: options.fail }, text: options.fail };
            if (input.tools) input.tools.enable.forEach((/** @type {string} */ name) => off.delete(name));
            if (input.tools) input.tools.disable.forEach((/** @type {string} */ name) => off.add(name));
            if (typeof input.agentTools === "boolean") all.on = input.agentTools;
        }
        return answer();
    };
    return { off, all, calls };
}

test("Settings… at the end of the ⋮ menu opens Settings › Session groups, as the palette's command does", async () => {
    const menu = menus();
    const host = load({ demo: "overview", services: { Menu: menu.Menu } });
    await flush();
    menu.pick.title = "Settings…";
    await moreButton(host).props.onPress();
    await flush();
    const items = menu.opened().items;
    assert.deepEqual([items[items.length - 2].kind, items[items.length - 1].title, items[items.length - 1].icon], ["separator", "Settings…", "settings-gear"]);
    assert.deepEqual(host.openedSettings, ["session-groups"]);
    host.commands.find((command) => command.id === "settings").run();
    assert.deepEqual(host.openedSettings, ["session-groups", "session-groups"]);
    const page = host.pages[0];
    assert.deepEqual([page.id, page.title, page.icon], ["session-groups", "Session groups", "folder"]);
});

test("Settings › Session groups loads the tools once it shows, and a switch turns one off on the server, then on again", async () => {
    const server = liveServer();
    const tools = withToolOptions(server);
    const host = load({ services: server.services });
    await flush();
    assert.equal(tools.calls.length, 0, "nothing loads before the page shows");
    assert.match(settingsPage(host).text, /Loading…/);
    await flush();
    let page = settingsPage(host);
    assert.deepEqual(page.lists, ["Agent tools"], "one server: no server name");
    assert.deepEqual(
        page.rows.map((row) => row.props.title),
        ["All tools", "List groups", "Find a session's group", "Start sessions", "Move sessions", "Take sessions out of groups", "Archive sessions"],
    );
    assert.equal(page.rows[4].props.description, "Moves a session into a group, creating the group if needed. Agents call it session_groups_move.");
    // The app's own server's rows are the ones settings search reveals.
    assert.deepEqual(host.pages[0].entries.map((/** @type {any} */ entry) => entry.id), page.rows.map((row) => row.props.id));
    assert.equal(page.switchOf("sg-tool-session_groups_move").props.checked, true);

    page.switchOf("sg-tool-session_groups_move").props.onChange({ checked: false });
    assert.equal(settingsPage(host).switchOf("sg-tool-session_groups_move").props.checked, false, "the switch moves at once");
    await flush();
    assert.deepEqual(tools.calls.at(-1), { method: "configure", input: { tools: { enable: [], disable: ["session_groups_move"] } } });
    assert.deepEqual([...tools.off], ["session_groups_move"]);
    page = settingsPage(host);
    assert.equal(page.switchOf("sg-tool-session_groups_move").props.checked, false);
    assert.equal(page.switchOf("sg-tool-session_groups_list").props.checked, true);

    // Another window, or an agent's server, changing them says so in an event.
    tools.off.add("session_groups_archive");
    server.events["rpc.session-groups."].Fire({ type: "rpc.session-groups.changed", data: {}, serverId: "local" });
    await flush();
    assert.equal(settingsPage(host).switchOf("sg-tool-session_groups_archive").props.checked, false);

    settingsPage(host).switchOf("sg-tool-session_groups_move").props.onChange({ checked: true });
    await flush();
    assert.deepEqual(tools.calls.at(-1), { method: "configure", input: { tools: { enable: ["session_groups_move"], disable: [] } } });
    assert.equal(settingsPage(host).switchOf("sg-tool-session_groups_move").props.checked, true);
});

test("All tools turns every tool off on the server and back on, and each tool keeps its own switch meanwhile", async () => {
    const server = liveServer();
    const tools = withToolOptions(server);
    tools.off.add("session_groups_archive");
    const host = load({ services: server.services });
    settingsPage(host);
    await flush();
    let page = settingsPage(host);
    assert.deepEqual([page.switchOf("sg-tool-all").props.checked, page.switchOf("sg-tool-session_groups_move").props.disabled], [true, false]);
    assert.match(page.rows[0].props.description, /^Agents can use the tools turned on below\./);

    page.switchOf("sg-tool-all").props.onChange({ checked: false });
    page = settingsPage(host);
    assert.equal(page.switchOf("sg-tool-all").props.checked, false, "the switch moves at once");
    assert.equal(page.switchOf("sg-tool-session_groups_move").props.disabled, true, "the tools' switches can't change while it's off");
    await flush();
    assert.deepEqual(tools.calls.at(-1), { method: "configure", input: { agentTools: false } });
    page = settingsPage(host);
    assert.equal(page.rows[0].props.description, "Agents have none of the tools below. Each keeps its own switch for when you turn this back on.");
    assert.deepEqual(
        ["session_groups_move", "session_groups_archive"].map((name) => page.switchOf(`sg-tool-${name}`).props.checked),
        [true, false],
        "each tool keeps its own switch",
    );

    page.switchOf("sg-tool-all").props.onChange({ checked: true });
    await flush();
    assert.deepEqual(tools.calls.at(-1), { method: "configure", input: { agentTools: true } });
    page = settingsPage(host);
    assert.deepEqual([page.switchOf("sg-tool-all").props.checked, page.switchOf("sg-tool-session_groups_archive").props.checked], [true, false]);
    assert.equal(page.switchOf("sg-tool-session_groups_move").props.disabled, false);
});

test("a switch the server can't flip goes back, and a toast says why", async () => {
    const server = liveServer();
    withToolOptions(server, { fail: "The disk is full." });
    const host = load({ services: server.services });
    settingsPage(host);
    await flush();
    settingsPage(host).switchOf("sg-tool-session_groups_create").props.onChange({ checked: false });
    await flush();
    assert.equal(settingsPage(host).switchOf("sg-tool-session_groups_create").props.checked, true);
    assert.deepEqual(host.toasts.map((toast) => [toast.variant, toast.title, toast.description]), [
        ["error", "Could not turn session_groups_create off", "The disk is full."],
    ]);
});

test("a server part from before the switches says it needs an update", async () => {
    const server = liveServer();
    withToolOptions(server, { old: true });
    const host = load({ services: server.services });
    settingsPage(host);
    await flush();
    const page = settingsPage(host);
    assert.equal(page.rows.length, 0);
    assert.match(page.text, /older Session groups, which can’t turn its tools off/);
});

test("the settings scene lists each server's tools under its name, with some off, and says why others can't", async () => {
    const host = load({ demo: "settings" });
    await flush();
    const page = settingsPage(host);
    assert.deepEqual(page.lists, [
        "Agent tools on Alex's MacBook Pro",
        "Agent tools on Linux dev box",
        "Agent tools on CI runner",
        "Agent tools on Old laptop",
        "Agent tools on Home server",
    ]);
    assert.equal(page.switchOf("sg-tool-session_groups_archive").props.checked, false);
    assert.equal(page.switchOf("sg-tool-session_groups_list").props.checked, true);
    assert.equal(page.switchOf("sg-tool-demo-1-session_groups_move").props.checked, false);
    assert.equal(page.switchOf("sg-tool-demo-1-session_groups_archive").props.checked, true);
    assert.match(page.text, /older Session groups/);
    assert.match(page.text, /Not connected/);
    assert.match(page.text, /The plugin isn’t installed on this server/);
    // In demo mode a switch changes only the made-up world.
    page.switchOf("sg-tool-session_groups_archive").props.onChange({ checked: true });
    await flush();
    assert.equal(settingsPage(host).switchOf("sg-tool-session_groups_archive").props.checked, true);
});
