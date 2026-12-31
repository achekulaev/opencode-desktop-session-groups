// Demo mode: the sidebar shows the made-up servers, groups and sessions of `scenes.js`, kept in memory, so nothing it
// does reaches a server or the saved prefs. `npm run demo` turns it on; see AGENTS.md.

const groups = require("./groups");
const { initialPrefs, createMemoryPrefs, serverPrefs, UNGROUPED } = require("./prefs");
const { scenes, agoMs } = require("./scenes");
const { PACKAGE } = require("./updates");
const { AGENT_TOOLS } = require("./tools");

const HOUR = 3600000;
/** The version of the plugin the made-up servers run. */
const DEMO_VERSION = "1.2.0";

/**
 * The plugin on a made-up server: with a newer version out when the scene says so. Updating it only waits a moment.
 * @param {string | undefined} latest
 * @param {() => void} notify
 */
function createDemoPlugin(latest, notify) {
    /** @type {import("./updates").PluginStatus | undefined} */
    let status = latest ? { target: `${PACKAGE}@latest`, version: DEMO_VERSION, outdated: true, updating: false, latest } : undefined;
    return {
        status: () => status,
        loaded: () => true,
        check: async () => {},
        async update() {
            const current = status;
            if (!current) return undefined;
            status = Object.assign({}, current, { updating: true });
            notify();
            await task.wait(2);
            status = Object.assign({}, current, { version: current.latest, outdated: false, updating: false, latest: undefined });
            notify();
            return status.version;
        },
    };
}

/**
 * @typedef {import("./scenes").Scene} Scene
 * @typedef {import("./scenes").DemoServer} DemoServer
 * @typedef {import("./scenes").DemoSubagent} DemoSubagent
 * @typedef {import("./groups").SessionEntry} SessionEntry
 * @typedef {{ id: string, parentID: string, title: string, directory: string, created: number, updated: number }} SubagentEntry
 * @typedef {{ path: string, directory?: string, context?: string, archived?: number }} GroupDefinition
 */

/**
 * What the demo adds to the world: picking a scene, and what a scene sets in the sidebar itself.
 * @typedef {object} DemoControls
 * @property {() => Promise<void>} pick Asks which scene to show.
 * @property {ScriptSignal<[string, { server: string, id: string, ago: number }[]]>} Applied Fires once the scene shows,
 *     with its search text and the sessions it has you read and leave, each `ago` milliseconds ago.
 * @property {() => void} start Shows the first scene.
 */

/**
 * One made-up server, in the shape `server.js` gives a live one. `count` numbers sessions across servers, so their
 * ids stay unique.
 * @param {DemoServer} spec
 * @param {string} key
 * @param {boolean} builtin
 * @param {Scene} scene
 * @param {{ value: number }} count
 * @param {() => void} notify
 */
function createDemoServer(spec, key, builtin, scene, count, notify) {
    const now = Date.now();
    const { home } = spec;
    const connected = spec.connected !== false;
    const plugin = spec.plugin !== false;
    /** @type {GroupDefinition[]} */
    let definitions = plugin
        ? spec.groups.map((group) =>
              Object.assign(
                  { path: group.path },
                  group.directory ? { directory: groups.expandHome(group.directory, home) } : {},
                  group.context ? { context: group.context } : {},
                  group.archived ? { archived: now } : {},
              ),
          )
        : [];
    /** @type {Map<string, string>} */
    const ids = new Map();
    /** @type {Map<string, SessionEntry>} */
    const roots = new Map();
    /** @type {Map<string, SubagentEntry>} */
    const children = new Map();
    /** @type {Set<string>} */
    const running = new Set();
    /** @type {Set<string>} */
    const waiting = new Set();
    /**
     * Background jobs still running, each with the sessions from its root down to the one that started it.
     * @type {Map<string, { job: { id: string, sessionID: string, kind: string, title: string, started: number }, line: string[] }>}
     */
    const jobs = new Map();
    /**
     * @param {string[]} line The sessions from the root down to the one that started them.
     * @param {import("./scenes").DemoJob[] | undefined} list
     */
    const addJobs = (line, list) => {
        const sessionID = line[line.length - 1];
        (list || []).forEach((job, at) => {
            const id = `${sessionID}_job_${at}`;
            jobs.set(id, { job: { id, sessionID, kind: job.kind, title: job.title, started: now - agoMs(job.ago) }, line });
        });
    };
    /** The session, or a subagent under it, has background jobs. @param {string} id */
    const behind = (id) => Array.from(jobs.values()).some((item) => item.line.includes(id));
    /** @type {Set<string>} */
    const expanded = new Set();
    /** @type {Set<string>} */
    const expandedInUnread = new Set();
    /** @param {string} title */
    const idFor = (title) => {
        const id = `demo_${++count.value}`;
        ids.set(title, id);
        return id;
    };

    /** `line` is the sessions from the root down to the subagents' parent. @param {string[]} line @param {DemoSubagent[]} list @param {string} directory */
    const addSubagents = (line, list, directory) => {
        for (const subagent of list) {
            const id = idFor(subagent.title);
            // Created in the order the scene lists them.
            children.set(id, { id, parentID: line[line.length - 1], title: subagent.title, directory, created: count.value, updated: now - agoMs(subagent.ago) });
            // As in the app, a running subagent shows a spinner on every session above it. One waiting for an answer is
            // running too, and shows a question mark above it instead.
            const above = line.concat([id]);
            if (subagent.running || subagent.asking) above.forEach((item) => running.add(item));
            if (subagent.asking) above.forEach((item) => waiting.add(item));
            addJobs(above, subagent.jobs);
            addSubagents(above, subagent.subagents || [], directory);
        }
    };

    const defaults = () => new Map(definitions.filter((group) => group.directory).map((group) => [group.path, /** @type {string} */ (group.directory)]));
    for (const session of spec.sessions) {
        const id = idFor(session.title);
        const updated = now - agoMs(session.ago);
        const state = session.state || "read";
        const directory = session.directory
            ? groups.expandHome(session.directory, home)
            : groups.resolveFolder(defaults(), session.group, home).directory;
        // Unread: it went idle after you last viewed it. A running session was read before its run started.
        const busy = state === "running" || state === "asking";
        const idle = state === "new" ? undefined : busy ? updated - HOUR : updated;
        roots.set(id, {
            id,
            title: session.title,
            directory,
            updated,
            idle,
            viewed: state === "unread" || state === "failed" ? undefined : idle,
            failed: state === "failed",
            empty: state === "new",
            archived: session.archived ? updated : undefined,
            group: session.group,
        });
        if (busy) running.add(id);
        if (state === "asking") waiting.add(id);
        addJobs([id], session.jobs);
        addSubagents([id], session.subagents || [], directory);
    }
    for (const title of scene.expanded || []) {
        const id = ids.get(title);
        if (id) expanded.add(id);
    }

    /** @param {string} parent */
    const childrenOf = (parent) =>
        Array.from(children.values())
            .filter((entry) => entry.parentID === parent)
            .sort(groups.newestFirst);

    /** @param {(list: GroupDefinition[]) => GroupDefinition[]} change */
    function setGroups(change) {
        definitions = change(definitions);
        notify();
    }

    const api = {
        list: async () => ({ groups: definitions, home }),
        /** @param {string} path @param {string | null} directory @param {string | null} context */
        async save(path, directory, context) {
            const known = definitions.find((item) => item.path === path);
            /** @type {GroupDefinition} */
            const group = Object.assign(
                { path },
                directory && directory.trim() ? { directory: groups.expandHome(directory.trim(), home) } : {},
                context && context.trim() ? { context: context.trim() } : {},
                known && known.archived ? { archived: known.archived } : {},
            );
            setGroups((list) => list.filter((item) => item.path !== path).concat([group]));
            return group;
        },
        /** @param {string} from @param {string} to */
        async rename(from, to) {
            setGroups((list) => {
                const kept = list.filter((item) => !groups.within(item.path, from));
                const moved = list
                    .filter((item) => groups.within(item.path, from))
                    .map((item) => Object.assign({}, item, { path: groups.rebase(item.path, from, to) }));
                // A group merged into an existing one keeps the existing one's settings.
                return kept.concat(moved.filter((item) => !kept.some((other) => other.path === item.path)));
            });
        },
        /** @param {string} path */
        async remove(path) {
            const parent = groups.parentOf(path);
            setGroups((list) => {
                const kept = list.filter((item) => !groups.within(item.path, path));
                return parent && !kept.some((item) => item.path === parent) ? kept.concat([{ path: parent }]) : kept;
            });
        },
        /** @param {string[]} paths */
        async import(paths) {
            setGroups((list) => list.concat(paths.filter((path) => !list.some((item) => item.path === path)).map((path) => ({ path }))));
        },
        /** @param {{ archive: string[], restore: string[] }} changes */
        async archive(changes) {
            const at = Date.now();
            setGroups((list) => {
                const next = list.map((item) => {
                    if (changes.restore.includes(item.path)) {
                        const copy = Object.assign({}, item);
                        delete copy.archived;
                        return copy;
                    }
                    return changes.archive.includes(item.path) && !item.archived ? Object.assign({}, item, { archived: at }) : item;
                });
                const added = changes.archive.filter((path) => !list.some((item) => item.path === path)).map((path) => ({ path, archived: at }));
                return next.concat(added);
            });
        },
    };

    const index = {
        status: () => /** @type {"idle" | "loading" | "ready" | "error"} */ ("ready"),
        refreshing: () => false,
        error: () => /** @type {string | undefined} */ (undefined),
        entries: () => Array.from(roots.values()),
        /** @param {string} id */
        get: (id) => roots.get(id),
        /** @param {string} id @param {Partial<SessionEntry>} fields */
        patch(id, fields) {
            const entry = roots.get(id);
            if (!entry) return;
            roots.set(id, Object.assign({}, entry, fields));
            notify();
        },
        /** @param {string} id */
        remove(id) {
            if (roots.delete(id)) notify();
        },
        ensure: () => Promise.resolve(),
        refresh() {},
    };

    const subagents = {
        /** @param {string} id */
        get: (id) => children.get(id),
        entries: () => Array.from(children.values()),
        childrenOf,
        /** @param {string} id @returns {boolean | undefined} */
        has: (id) => childrenOf(id).length > 0,
        /** @param {string} id @param {boolean} [inUnread] */
        isExpanded: (id, inUnread) => (inUnread ? expandedInUnread : expanded).has(id),
        /** @param {string} _id */
        probe: async (_id) => {},
        /** @param {string} _id */
        load: async (_id) => {},
        /** @param {string} id @param {boolean} [inUnread] */
        toggle(id, inUnread) {
            const set = inUnread ? expandedInUnread : expanded;
            if (!set.delete(id)) set.add(id);
            notify();
        },
        /** @param {string} _id */
        trace: async (_id) => {},
        /** @param {string} _query @param {() => boolean} _stale */
        search: async (_query, _stale) => {},
        refresh() {},
    };

    const settings = {
        api,
        paths: () => definitions.map((group) => group.path),
        defaults,
        contexts: () => new Map(definitions.filter((group) => group.context).map((group) => [group.path, /** @type {string} */ (group.context)])),
        archived: () => new Set(definitions.filter((group) => group.archived).map((group) => group.path)),
        home: () => (plugin ? home : undefined),
        missing: () => !plugin,
        loaded: () => true,
        ensure: () => Promise.resolve(),
        refresh() {},
    };

    /** The agent tools turned off on the server. @type {Set<string>} */
    const toolsOff = new Set(spec.toolsOff || []);
    let allOn = spec.agentTools !== false;
    const tools = {
        /** @returns {"idle" | "loading" | "ready" | "old" | "error"} */
        status: () => (spec.toolSettings === false ? "old" : "ready"),
        error: () => /** @type {string | undefined} */ (undefined),
        list: () => AGENT_TOOLS.map((tool) => ({ name: tool.name, title: tool.title, description: tool.description, enabled: !toolsOff.has(tool.name) })),
        allOn: () => allOn,
        ensure() {},
        refresh() {},
        /** @param {string} name @param {boolean} enabled */
        async set(name, enabled) {
            if (enabled) toolsOff.delete(name);
            else toolsOff.add(name);
            notify();
        },
        /** @param {boolean} enabled */
        async setAll(enabled) {
            allOn = enabled;
            notify();
        },
    };

    // The sidebar updates its own copy of a session after each change, so there's nothing else to keep.
    const done = async () => {};
    const writer = {
        setGroup: done,
        rename: done,
        /** Archiving stops the session's work, as it does on a live server. @param {string} id @param {boolean} archived */
        async setArchived(id, archived) {
            if (!archived) return;
            /** @param {string} other */
            const within = (other) => {
                for (let current = /** @type {string | undefined} */ (other), depth = 0; current && depth < 20; depth++) {
                    if (current === id) return true;
                    const child = children.get(current);
                    current = child && child.parentID;
                }
                return false;
            };
            for (const other of Array.from(running)) if (within(other)) running.delete(other);
            for (const other of Array.from(waiting)) if (within(other)) waiting.delete(other);
            for (const [job, item] of Array.from(jobs)) if (item.line.includes(id)) jobs.delete(job);
            notify();
        },
        view: done,
        remove: done,
        /** @param {string} id */
        async stopJob(id) {
            if (jobs.delete(id)) notify();
        },
        /** @param {{ directory: string, group?: string }} input */
        async create(input) {
            const id = `demo_new_${++count.value}`;
            roots.set(id, { id, title: "Untitled session", directory: input.directory, updated: Date.now(), empty: true, group: input.group });
            notify();
            return id;
        },
    };

    const data = {
        key,
        builtin,
        setInfo() {},
        name: () => spec.name,
        local: () => builtin,
        connected: () => connected,
        index,
        subagents,
        settings,
        tools,
        plugin: createDemoPlugin(plugin && connected ? spec.update : undefined, notify),
        writer,
        /** @param {string} id */
        working: (id) => connected && running.has(id),
        /** @param {string} id */
        asking: (id) => connected && waiting.has(id),
        /** @param {string} id */
        background: (id) => connected && behind(id),
        /** @param {string} id */
        jobsOf: (id) =>
            Array.from(jobs.values(), (item) => item.job)
                .filter((job) => job.sessionID === id)
                .sort((a, b) => b.started - a.started),
        running: () => running,
        onEvent() {},
        // Only a `new` session or one made in the demo is empty, and nothing happens in either.
        hasContent: async () => false,
    };
    return { data, ids };
}

/**
 * The demo world: one scene's made-up servers, switched with the "Show demo scene…" command.
 * @param {WindowContext} ctx
 * @param {string} sceneId The scene to start with.
 * @param {() => void} notify
 * @returns {import("./state").World}
 */
function createDemoWorld(ctx, sceneId, notify) {
    const Dialog = ctx.GetService("Dialog");
    const prefs = createMemoryPrefs(initialPrefs(), notify);
    const CurrentChanged = /** @type {ScriptSignal<[]>} */ (ctx.CreateSignal());
    const Applied = /** @type {ScriptSignal<[string, { server: string, id: string, ago: number }[]]>} */ (ctx.CreateSignal());
    /** @type {any[]} */
    let servers = [];
    /** @type {{ server: string, id: string } | undefined} */
    let current;
    let shown = "";

    /** @param {Scene} scene */
    function apply(scene) {
        const specs = [scene.world].concat(scene.world.servers || []);
        const count = { value: 0 };
        const built = specs.map((spec, at) => createDemoServer(spec, at === 0 ? "demo" : `demo-${at}`, at === 0, scene, count, notify));
        // Each server collapses and pins the scene's groups it has.
        /** @param {DemoServer} spec @param {string[] | undefined} wanted */
        const groupsOn = (spec, wanted) => {
            const paths = groups.withAncestors(
                spec.groups.map((group) => group.path).concat(spec.sessions.filter((session) => session.group).map((session) => /** @type {string} */ (session.group))),
            );
            return (wanted || []).filter((path) => paths.has(path));
        };
        /** @param {DemoServer} spec */
        const collapsedOn = (spec) => groupsOn(spec, scene.collapsed).concat(scene.ungroupedCollapsed ? [UNGROUPED] : []);
        /** @type {Record<string, { collapsed: string[], unread: string[], pinned: string[], arranged: string[] }>} */
        const others = {};
        built.slice(1).forEach(({ data }, at) => {
            others[data.key] = { collapsed: collapsedOn(specs[at + 1]), unread: [], pinned: groupsOn(specs[at + 1], scene.pinned), arranged: [] };
        });
        shown = scene.id;
        servers = built.map((item) => item.data);
        current = undefined;
        for (const { data, ids } of built) {
            const id = ids.get(scene.current);
            if (id && !current) current = { server: data.key, id };
        }
        prefs.set(
            Object.assign(initialPrefs(), {
                collapsed: collapsedOn(specs[0]),
                pinned: groupsOn(specs[0], scene.pinned),
                servers: others,
                collapsedServers: built.filter(({ data }) => (scene.collapsedServers || []).includes(data.name())).map(({ data }) => data.key),
                showArchived: scene.showArchived || false,
                showUnread: scene.showUnread || false,
                groupSort: scene.groupSort || initialPrefs().groupSort,
            }),
        );
        CurrentChanged.Fire();
        /** @type {{ server: string, id: string, ago: number }[]} */
        const leaving = [];
        for (const { title, ago } of scene.leaving || [])
            for (const { data, ids } of built) {
                const id = ids.get(title);
                if (id) leaving.push({ server: data.key, id, ago: agoMs(ago) });
            }
        Applied.Fire(scene.query || "", leaving);
        notify();
    }

    /** Opening a session reads it, as in the app. @param {string} server @param {string} id */
    function open(server, id) {
        current = { server, id };
        const data = servers.find((item) => item.key === server);
        if (data) {
            const entry = data.index.get(id);
            if (entry && entry.idle !== undefined) data.index.patch(id, { viewed: entry.idle });
            serverPrefs(prefs, data.key, data.builtin).update((draft) => {
                draft.unread = draft.unread.filter((item) => item !== id);
            });
        }
        CurrentChanged.Fire();
        notify();
        return true;
    }

    return {
        prefs,
        servers: () => servers,
        current: () => current,
        CurrentChanged,
        open,
        demo: {
            Applied,
            start: () => apply(scenes.find((scene) => scene.id === sceneId) || scenes[0]),
            async pick() {
                const id = await Dialog.SelectAsync({
                    title: "Show demo scene",
                    body: "Pick the scene shown again to reset it.",
                    value: shown,
                    options: scenes.map((scene) => ({ value: scene.id, label: scene.title, description: scene.description })),
                });
                const scene = scenes.find((item) => item.id === id);
                if (scene) apply(scene);
            },
        },
    };
}

module.exports = { createDemoWorld };
