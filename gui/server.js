// One server's sessions, subagents, groups and status, loaded the first time the sidebar needs them and kept current
// from the server's events. Everything here talks to the server over HTTP through the host's `Server` service.

const groups = require("./groups");
const { createPluginStatus } = require("./updates");

const PAGE_SIZE = 200;
/** How long `ensure` waits for a first load before it lets its callers go on. */
const READY_TIMEOUT = 15;
/** The most parents a line of subagents follows, against a loop in the data. */
const MAX_DEPTH = 32;
/** How long to wait before each new try while the plugin's server part isn't running, in seconds. */
const RETRY_DELAYS = [0.1, 0.25, 0.5, 1, 2];
/** Messages a session can hold before anything is said in it: what the user picked for it. */
const SETUP_MESSAGES = new Set(["agent-switched", "model-switched", "location-switched"]);
/** A session with more messages than this holds content. */
const CONTENT_PAGE = 20;
/** The forms that ask the user something, as the app's sidebar counts them. */
const QUESTION_KINDS = new Set(["question", "mcp-elicitation", "websearch.provider"]);

const RPC_ID = "session-groups";

/** The message for a server that doesn't run the plugin's server part. */
const MISSING_MESSAGE =
    "Install the plugin on that server too, with opencode plugin add opencode-desktop-session-groups@latest, to keep groups, default folders and context there.";

const titleOf = (/** @type {string | undefined} */ title) => (title && title.trim()) || "Untitled session";

/** The later of two optional times. @param {number | undefined} a @param {number | undefined} b */
const latest = (a, b) => (a === undefined ? b : b === undefined ? a : Math.max(a, b));

/**
 * The session never ran and holds no history: not a fork, no tokens used, as one the user just created.
 * @param {any} info
 */
const neverRan = (info) =>
    info.time.busy === undefined &&
    info.time.idle === undefined &&
    !info.fork &&
    (!info.tokens || (info.tokens.input === 0 && info.tokens.output === 0));

/** @param {any} info @returns {import("./groups").SessionEntry} */
function toEntry(info) {
    return {
        id: info.id,
        title: titleOf(info.title),
        directory: info.location.directory,
        updated: groups.activityTime(info.time),
        archived: info.time.archived,
        idle: info.time.idle,
        viewed: info.time.viewed,
        failed: info.outcome === "failed",
        empty: neverRan(info),
        model: info.model
            ? Object.assign({ providerID: info.model.providerID, id: info.model.id }, info.model.variant ? { variant: info.model.variant } : {})
            : undefined,
        group: groups.readGroup(info.metadata),
    };
}

/** What an answer that isn't 2xx says went wrong. @param {ServerResponse} res */
function failure(res) {
    const body = res.json && typeof res.json === "object" ? res.json : undefined;
    if (body && typeof body.message === "string" && body.message) return body.message;
    if (res.status === 0) return res.error || "The server didn't answer.";
    return (res.text && res.text.slice(0, 300)) || `The server answered ${res.status}.`;
}

/**
 * A function that resolves the promises `ensure` handed out: once the first load ends, or after a while.
 * @returns {{ wait: () => Promise<void>, settle: () => void }}
 */
function createWaiters() {
    /** @type {(() => void)[]} */
    let waiting = [];
    const settle = () => {
        const pending = waiting;
        waiting = [];
        pending.forEach((resolve) => resolve());
    };
    return {
        wait: () =>
            new Promise((resolve) => {
                waiting.push(resolve);
                task.delay(READY_TIMEOUT, settle);
            }),
        settle,
    };
}

/**
 * @typedef {object} ServerEnv
 * @property {ServerService} Server
 * @property {() => void} notify Asks the sidebar to draw again.
 */

/**
 * The data of one server the app lists.
 * @param {ServerEnv} env
 * @param {string} key The server's `ServerInfo.key`: `local` for the app's own.
 */
function createServer(env, key) {
    const { Server, notify } = env;
    const builtin = key === "local";
    /** @type {ServerInfo | undefined} */
    let info;

    const options = () => ({ server: key });

    /** @param {HttpMethod} method @param {string} path @param {any} [body] */
    async function request(method, path, body) {
        const res = await Server.RequestAsync(method, path, body, options());
        if (!res.ok) throw new Error(failure(res));
        return res.json;
    }

    const enc = (/** @type {string} */ text) => Server.EncodeUri(text);

    // ---- Root sessions ---------------------------------------------------------------------------------------------

    /** @type {Map<string, import("./groups").SessionEntry>} */
    const byId = new Map();
    const sessions = {
        /** @type {"idle" | "loading" | "ready" | "error"} */
        status: "idle",
        refreshing: false,
        /** @type {string | undefined} */
        error: undefined,
        wanted: false,
        generation: 0,
        waiters: createWaiters(),
    };

    async function loadSessions() {
        const run = ++sessions.generation;
        if (sessions.status === "ready") sessions.refreshing = true;
        else {
            sessions.status = "loading";
            sessions.error = undefined;
        }
        notify();
        try {
            /** @type {Map<string, import("./groups").SessionEntry>} */
            const next = new Map();
            let page = await request("GET", `/api/session?parentID=null&limit=${PAGE_SIZE}`);
            for (;;) {
                for (const item of page.data) if (!item.parentID) next.set(item.id, toEntry(item));
                const cursor = page.cursor && page.cursor.next;
                if (!cursor || page.data.length === 0) break;
                page = await request("GET", `/api/session?cursor=${enc(cursor)}&limit=${PAGE_SIZE}`);
            }
            if (run !== sessions.generation) return;
            byId.clear();
            next.forEach((entry, id) => byId.set(id, entry));
            sessions.status = "ready";
            sessions.refreshing = false;
            sessions.error = undefined;
        } catch (error) {
            if (run !== sessions.generation) return;
            sessions.refreshing = false;
            if (sessions.status !== "ready") {
                sessions.status = "error";
                sessions.error = groups.errorMessage(error);
            }
        }
        notify();
        sessions.waiters.settle();
    }

    /** @param {string} id @param {Partial<import("./groups").SessionEntry>} fields */
    function patch(id, fields) {
        const entry = byId.get(id);
        if (!entry) return;
        byId.set(id, Object.assign({}, entry, fields));
        notify();
    }

    /** Reads one session again. A read can land before the server saved the latest run, so times only move forward. */
    async function refreshOne(/** @type {string} */ id) {
        try {
            const answer = await request("GET", `/api/session/${enc(id)}`);
            const item = answer && answer.data;
            if (!item || item.parentID) return;
            const next = toEntry(item);
            const known = byId.get(item.id);
            byId.set(
                item.id,
                known
                    ? Object.assign({}, next, {
                          idle: latest(known.idle, next.idle),
                          viewed: latest(known.viewed, next.viewed),
                          updated: Math.max(known.updated, next.updated),
                          empty: known.empty && next.empty,
                      })
                    : next,
            );
            notify();
        } catch (_) {
            // The session is gone or the server is unreachable; the next full load settles it.
        }
    }

    /** Something happened in the session, so it's not empty anymore. @param {string} id */
    function used(id) {
        const entry = byId.get(id);
        if (entry && entry.empty) patch(id, { empty: false });
    }

    // ---- Subagents -------------------------------------------------------------------------------------------------

    /**
     * @typedef {object} SubagentEntry
     * @property {string} id
     * @property {string} parentID The session that started it: a root session or another subagent.
     * @property {string} title
     * @property {string} directory
     * @property {number} created
     * @property {number} updated
     */

    /** @type {Map<string, SubagentEntry>} */
    const subById = new Map();
    /** Whether the session started at least one subagent, once known. @type {Map<string, boolean>} */
    const hasSubagents = new Map();
    /** Sessions whose subagents have all loaded. @type {Set<string>} */
    const loadedSubagents = new Set();
    /** Sessions whose subagents show, in memory only. @type {Set<string>} */
    const expanded = new Set();
    /** The same for the copies of sessions in the Unread group, which expand on their own. @type {Set<string>} */
    const expandedInUnread = new Set();
    /** @type {Set<string>} */
    const probing = new Set();
    /** Sessions whose subagents `load` is loading. @type {Set<string>} */
    const firstLoads = new Set();
    /** @type {Map<string, Promise<SubagentEntry | undefined>>} */
    const lookups = new Map();
    /** @type {Map<string, number>} */
    const subLoads = new Map();
    let subVersion = 0;
    /** @type {{ version: number, map: Map<string, SubagentEntry[]> }} */
    let byParentCache = { version: -1, map: new Map() };

    const subChanged = () => {
        subVersion++;
        notify();
    };

    /** Each session's known subagents, newest first by their last activity, as root sessions are. */
    function byParent() {
        if (byParentCache.version === subVersion) return byParentCache.map;
        /** @type {Map<string, SubagentEntry[]>} */
        const map = new Map();
        for (const entry of subById.values()) {
            const list = map.get(entry.parentID);
            if (list) list.push(entry);
            else map.set(entry.parentID, [entry]);
        }
        for (const list of map.values()) list.sort(groups.newestFirst);
        byParentCache = { version: subVersion, map };
        return map;
    }

    /** @param {any} item */
    function remember(item) {
        const parentID = item.parentID;
        if (!parentID) return;
        const known = subById.get(item.id);
        const updated = groups.activityTime(item.time);
        subById.set(item.id, {
            id: item.id,
            parentID,
            title: titleOf(item.title),
            directory: item.location.directory,
            created: item.time.created,
            updated: known ? Math.max(known.updated, updated) : updated,
        });
        hasSubagents.set(parentID, true);
        subChanged();
    }

    /** @param {string} id @param {Partial<SubagentEntry>} fields */
    function patchSub(id, fields) {
        const entry = subById.get(id);
        if (!entry) return;
        subById.set(id, Object.assign({}, entry, fields));
        subChanged();
    }

    /** @param {string} id */
    function touchSub(id) {
        const entry = subById.get(id);
        const at = Date.now();
        if (entry && at > entry.updated) patchSub(id, { updated: at });
    }

    /** Forgets a deleted session, root or subagent. @param {string} id */
    function forgetSub(id) {
        const entry = subById.get(id);
        subById.delete(id);
        hasSubagents.delete(id);
        loadedSubagents.delete(id);
        expanded.delete(id);
        expandedInUnread.delete(id);
        const parentID = entry && entry.parentID;
        if (parentID && loadedSubagents.has(parentID)) {
            let any = false;
            for (const other of subById.values()) if (other.parentID === parentID) any = true;
            if (!any) hasSubagents.set(parentID, false);
        }
        subChanged();
    }

    /** Loads all of the session's subagents, keeping the ones already shown until they're in. @param {string} id */
    async function loadSubagents(id) {
        const run = (subLoads.get(id) || 0) + 1;
        subLoads.set(id, run);
        const started = Date.now();
        try {
            /** @type {any[]} */
            const found = [];
            let page = await request("GET", `/api/session?parentID=${enc(id)}&limit=${PAGE_SIZE}`);
            for (;;) {
                for (const item of page.data) if (item.parentID === id) found.push(item);
                const cursor = page.cursor && page.cursor.next;
                if (!cursor || page.data.length < PAGE_SIZE) break;
                page = await request("GET", `/api/session?cursor=${enc(cursor)}&limit=${PAGE_SIZE}`);
            }
            if (subLoads.get(id) !== run) return;
            const ids = new Set(found.map((item) => item.id));
            // Gone since: deleted while no event reached us. One created during the load arrives by its event.
            for (const entry of byParent().get(id) || []) if (!ids.has(entry.id) && entry.created < started) forgetSub(entry.id);
            found.forEach(remember);
            hasSubagents.set(id, found.length > 0);
            loadedSubagents.add(id);
            subChanged();
        } catch (_) {
            // The server is unreachable; expanding again tries again.
        }
    }

    /** The session's entry, from the server; undefined for a root session. @param {string} id */
    function lookup(id) {
        let pending = lookups.get(id);
        if (!pending) {
            pending = (async () => {
                try {
                    const answer = await request("GET", `/api/session/${enc(id)}`);
                    if (answer && answer.data) remember(answer.data);
                    return subById.get(id);
                } catch (_) {
                    return undefined;
                } finally {
                    lookups.delete(id);
                }
            })();
            lookups.set(id, pending);
        }
        return pending;
    }

    /** Makes sure the session and every subagent above it are known, up to its root session. @param {string} id */
    async function trace(id) {
        let current = /** @type {string | undefined} */ (id);
        for (let depth = 0; current && !byId.has(current) && depth < MAX_DEPTH; depth++) {
            const entry = subById.get(current) || (await lookup(current));
            current = entry && entry.parentID;
        }
    }

    /** Asks the server, once per session, whether it started any subagent. @param {string} id */
    async function probe(id) {
        if (!connected() || hasSubagents.has(id) || probing.has(id)) return;
        probing.add(id);
        try {
            const page = await request("GET", `/api/session?parentID=${enc(id)}&limit=1`);
            if (!hasSubagents.has(id)) {
                hasSubagents.set(id, page.data.some((/** @type {any} */ item) => item.parentID === id));
                subChanged();
            }
        } catch (_) {
            // The next hover asks again.
        } finally {
            probing.delete(id);
        }
    }

    /** Asks the server for sessions whose titles match, and keeps the subagents among them with the lines above them. */
    async function searchSubagents(/** @type {string} */ query, /** @type {() => boolean} */ stale) {
        if (!connected()) return;
        try {
            let page = await request("GET", `/api/session?search=${enc(query)}&limit=${PAGE_SIZE}`);
            for (;;) {
                if (stale()) return;
                const found = page.data.filter((/** @type {any} */ item) => item.parentID);
                found.forEach(remember);
                await Promise.all(found.map((/** @type {any} */ item) => trace(item.parentID)));
                const cursor = page.cursor && page.cursor.next;
                if (stale() || !cursor || page.data.length < PAGE_SIZE) break;
                page = await request("GET", `/api/session?cursor=${enc(cursor)}&limit=${PAGE_SIZE}`);
            }
        } catch (_) {
            // The server is unreachable: the search shows root sessions only.
        }
    }

    const subagents = {
        /** @param {string} id */
        get: (id) => subById.get(id),
        entries: () => Array.from(subById.values()),
        /** The session's known subagents, newest first. @param {string} id */
        childrenOf: (id) => byParent().get(id) || [],
        /** The session started at least one subagent; undefined until that's known. @param {string} id */
        has: (id) => hasSubagents.get(id),
        /** The session's subagents show, in its group or, with `inUnread`, in the Unread group. @param {string} id @param {boolean} [inUnread] */
        isExpanded: (id, inUnread) => (inUnread ? expandedInUnread : expanded).has(id),
        probe,
        /**
         * Loads the session's subagents once, so its copy in the Unread group can tell which of them still go on.
         * Events keep them up to date after that.
         * @param {string} id
         */
        async load(id) {
            if (!connected() || loadedSubagents.has(id) || hasSubagents.get(id) === false || firstLoads.has(id)) return;
            firstLoads.add(id);
            try {
                await loadSubagents(id);
            } finally {
                firstLoads.delete(id);
            }
        },
        /**
         * Shows or hides the session's subagents, in its group or, with `inUnread`, in the Unread group, loading them as
         * it expands.
         * @param {string} id @param {boolean} [inUnread]
         */
        toggle(id, inUnread) {
            const set = inUnread ? expandedInUnread : expanded;
            if (set.has(id)) set.delete(id);
            else {
                set.add(id);
                task.spawn(loadSubagents, id);
            }
            subChanged();
        },
        trace,
        search: searchSubagents,
        /** Loads the subagents of every expanded session again. */
        refresh() {
            for (const id of new Set([...expanded, ...expandedInUnread])) task.spawn(loadSubagents, id);
        },
    };

    // ---- Groups the server part keeps ------------------------------------------------------------------------------

    const settings = {
        /** @type {{ path: string, directory?: string, context?: string, archived?: number }[]} */
        groups: [],
        /** @type {string | undefined} */
        home: undefined,
        loaded: false,
        /** The server answers, but doesn't run the plugin's server part. */
        missing: false,
        wanted: false,
        waiters: createWaiters(),
        version: 0,
    };
    /** @type {{ version: number, defaults: Map<string, string>, contexts: Map<string, string>, archived: Set<string> }} */
    let derived = { version: -1, defaults: new Map(), contexts: new Map(), archived: new Set() };

    function derive() {
        if (derived.version === settings.version) return derived;
        /** @type {Map<string, string>} */
        const defaults = new Map();
        /** @type {Map<string, string>} */
        const contexts = new Map();
        /** @type {Set<string>} */
        const archived = new Set();
        for (const group of settings.groups) {
            if (group.directory) defaults.set(group.path, group.directory);
            if (group.context) contexts.set(group.path, group.context);
            if (group.archived) archived.add(group.path);
        }
        derived = { version: settings.version, defaults, contexts, archived };
        return derived;
    }

    /**
     * Calls the server part's RPC, again while it isn't running yet: the server stops a folder's services, plugins
     * included, after a while without use, and answers the call that starts them again before the plugin has loaded.
     * Every method can safely run twice. Rejects with an `Error` whose `missing` is set when the server part never
     * answered.
     * @param {string} method
     * @param {Record<string, any>} input
     */
    async function rpc(method, input) {
        for (let attempt = 0; ; attempt++) {
            const res = await Server.RpcAsync(RPC_ID, method, input, options());
            if (res.ok) return res.json ? res.json.output : undefined;
            const body = res.json && typeof res.json === "object" ? res.json : {};
            if (body.type === "rpc.unavailable") {
                if (attempt < RETRY_DELAYS.length) {
                    await task.wait(RETRY_DELAYS[attempt]);
                    continue;
                }
                const error = new Error("The plugin's server part is not running. Try again in a moment.");
                /** @type {any} */ (error).missing = true;
                throw error;
            }
            const error = new Error(failure(res));
            // Such as `rpc.method_not_found` from an older server part.
            /** @type {any} */ (error).type = body.type;
            throw error;
        }
    }

    const api = {
        list: () => rpc("list", {}),
        /** @param {string} path @param {string | null} directory @param {string | null} context */
        save: (path, directory, context) => rpc("save", { path, directory, context }),
        /** @param {string} from @param {string} to */
        rename: (from, to) => rpc("rename", { from, to }),
        /** @param {string} path */
        remove: (path) => rpc("remove", { path }),
        /** @param {string[]} paths */
        import: (paths) => rpc("import", { paths }),
        /** @param {{ archive: string[], restore: string[] }} changes */
        archive: (changes) => rpc("archive", { archive: changes.archive, restore: changes.restore }),
    };

    async function loadSettings() {
        try {
            const list = await api.list();
            settings.groups = Array.isArray(list && list.groups) ? list.groups : [];
            settings.home = list && list.home;
            settings.loaded = true;
            settings.missing = false;
            settings.version++;
            notify();
        } catch (error) {
            // Without the server part, the groups come from the sessions alone. The app's own server runs it, so there,
            // and on a server it answered on before, it's only starting. Else the server is unreachable, and the next
            // change or refresh loads again.
            if (/** @type {any} */ (error).missing && !builtin && !settings.loaded) {
                settings.loaded = true;
                settings.missing = true;
                settings.version++;
                notify();
            }
        }
        settings.waiters.settle();
    }

    const groupSettings = {
        api,
        /** Every group the server keeps, empty ones included. */
        paths: () => settings.groups.map((group) => group.path),
        /** Each group's own default folder, by path. */
        defaults: () => derive().defaults,
        /** Each group's own context, by path. */
        contexts: () => derive().contexts,
        /** The groups archived themselves; their subgroups are archived with them. */
        archived: () => derive().archived,
        /** The home folder of the user running OpenCode on the server; undefined until loaded. */
        home: () => settings.home,
        /** The server doesn't run the plugin's server part, so it keeps no groups of its own. */
        missing: () => settings.missing,
        loaded: () => settings.loaded,
        /** @returns {Promise<void>} */
        ensure() {
            if (!settings.wanted) {
                settings.wanted = true;
                if (connected()) task.spawn(loadSettings);
            }
            if (settings.loaded) return Promise.resolve();
            return settings.waiters.wait();
        },
        refresh() {
            if (!settings.wanted) return void groupSettings.ensure();
            if (connected()) task.spawn(loadSettings);
        },
    };

    // ---- Agent tools, as Settings › Session groups turns them on and off ----------------------------------------------

    const toolOptions = {
        /** @type {{ name: string, title: string, description: string, enabled?: boolean }[]} */
        list: [],
        /**
         * `old` for a server part from before its tools could be turned off.
         * @type {"idle" | "loading" | "ready" | "old" | "error"}
         */
        status: /** @type {"idle" | "loading" | "ready" | "old" | "error"} */ ("idle"),
        /** @type {string | undefined} */
        error: undefined,
        wanted: false,
        /** Switches flipped here that the server hasn't confirmed yet, by tool name. @type {Map<string, boolean>} */
        pending: new Map(),
        /** False: agents have none of the tools, whatever their own switches say. */
        all: true,
        /** The switch for all of them, flipped here and not confirmed yet. @type {boolean | undefined} */
        pendingAll: /** @type {boolean | undefined} */ (undefined),
    };

    /** @param {any} answer */
    function applyTools(answer) {
        toolOptions.list = Array.isArray(answer && answer.tools) ? answer.tools : [];
        toolOptions.all = !(answer && answer.agentTools === false);
        toolOptions.status = "ready";
        toolOptions.error = undefined;
    }

    async function loadTools() {
        if (toolOptions.status !== "ready") {
            toolOptions.status = "loading";
            notify();
        }
        try {
            applyTools(await rpc("options", {}));
        } catch (error) {
            if (/** @type {any} */ (error).type === "rpc.method_not_found") toolOptions.status = "old";
            else if (toolOptions.status !== "ready") {
                toolOptions.status = "error";
                toolOptions.error = groups.errorMessage(error);
            }
        }
        notify();
    }

    const tools = {
        status: () => toolOptions.status,
        error: () => toolOptions.error,
        /**
         * Each tool the server part adds, with its switch as it was last flipped here.
         * @returns {{ name: string, title: string, description: string, enabled: boolean }[]}
         */
        list: () =>
            toolOptions.list.map((tool) => {
                const pending = toolOptions.pending.get(tool.name);
                return { name: tool.name, title: tool.title, description: tool.description, enabled: pending === undefined ? tool.enabled !== false : pending };
            }),
        /** Whether agents get the tools whose own switches are on, as the switch for all of them was last flipped here. */
        allOn: () => (toolOptions.pendingAll === undefined ? toolOptions.all : toolOptions.pendingAll),
        /** Loads them the first time Settings shows them; events keep them current after that. */
        ensure() {
            if (toolOptions.wanted) return;
            toolOptions.wanted = true;
            if (connected()) task.spawn(loadTools);
        },
        refresh() {
            if (toolOptions.wanted && connected()) task.spawn(loadTools);
        },
        /**
         * Turns the tool on or off on the server. The switch shows the change at once. Throws with the server's reason.
         * @param {string} name @param {boolean} enabled
         */
        async set(name, enabled) {
            toolOptions.pending.set(name, enabled);
            notify();
            try {
                applyTools(await rpc("configure", { tools: enabled ? { enable: [name], disable: [] } : { enable: [], disable: [name] } }));
            } finally {
                if (toolOptions.pending.get(name) === enabled) toolOptions.pending.delete(name);
                notify();
            }
        },
        /**
         * Gives agents the tools whose own switches are on, or none of them. Throws with the server's reason.
         * @param {boolean} enabled
         */
        async setAll(enabled) {
            toolOptions.pendingAll = enabled;
            notify();
            try {
                applyTools(await rpc("configure", { agentTools: enabled }));
            } finally {
                if (toolOptions.pendingAll === enabled) toolOptions.pendingAll = undefined;
                notify();
            }
        },
    };

    // ---- What's running, and what waits for an answer ----------------------------------------------------------------

    /** Sessions running now, as the server's events say. @type {Set<string>} */
    const running = new Set();
    /** Question forms waiting for an answer, by session. @type {Map<string, Set<string>>} */
    const forms = new Map();
    /** Permission prompts waiting for an answer, such as Allow shell, by session. @type {Map<string, Set<string>>} */
    const permissions = new Map();
    /**
     * A background job running now: a shell command, a Code Mode script, an image or video being made, or a subagent.
     * @typedef {object} JobEntry
     * @property {string} id
     * @property {string} sessionID The session that started it: a root session or a subagent.
     * @property {string} kind `shell`, `codemode`, `image`, `video` or `subagent`.
     * @property {string} title What it runs or makes: a shell command, or the file it writes.
     * @property {number} started
     */
    /** Background jobs running now, by id. @type {Map<string, JobEntry>} */
    const jobs = new Map();
    let statusVersion = 0;
    /** @type {{ key: string, working: Set<string>, asking: Set<string>, background: Set<string> }} */
    let closures = { key: "", working: new Set(), asking: new Set(), background: new Set() };

    const statusChanged = () => {
        statusVersion++;
        notify();
    };

    /** The session that started the given one, once known. @param {string} id */
    function parentOf(id) {
        const sub = subById.get(id);
        return sub && sub.parentID;
    }

    /** The sessions and every session above each of them, up to its root. @param {Iterable<string>} ids */
    function withParents(ids) {
        /** @type {Set<string>} */
        const found = new Set();
        for (const id of ids)
            for (let current = /** @type {string | undefined} */ (id), depth = 0; current && !found.has(current) && depth < MAX_DEPTH; depth++) {
                found.add(current);
                current = parentOf(current);
            }
        return found;
    }

    /** Sessions that run, or whose subagents do, ones waiting for an answer, and ones with background jobs, or whose subagents are. */
    function closure() {
        const digest = `${statusVersion}:${subVersion}`;
        if (closures.key === digest) return closures;
        closures = {
            key: digest,
            working: withParents(running),
            asking: withParents([...forms.keys(), ...permissions.keys()]),
            background: withParents(Array.from(jobs.values(), (job) => job.sessionID)),
        };
        return closures;
    }

    /** The session, root or subagent, or one of its subagents runs. @param {string} id */
    const working = (id) => closure().working.has(id);

    /** The session, root or subagent, or one of its subagents waits for the user's answer. @param {string} id */
    const asking = (id) => closure().asking.has(id);

    /**
     * The session, root or subagent, or one of its subagents has background work running, such as a shell command,
     * even while its agent is done. @param {string} id
     */
    const background = (id) => closure().background.has(id);

    /**
     * The session's own background jobs that list under it, newest first. Background subagents list as subagents.
     * @param {string} id
     */
    const jobsOf = (id) =>
        Array.from(jobs.values())
            .filter((job) => job.sessionID === id && job.kind !== "subagent")
            .sort((a, b) => b.started - a.started);

    /** Reads which sessions run, wait for answers and have background jobs now, as on each new connection. */
    async function loadStatus() {
        task.spawn(loadJobs);
        try {
            const answer = await request("GET", "/api/session/active");
            const ids = Object.keys((answer && answer.data) || {});
            running.clear();
            ids.forEach((id) => running.add(id));
            statusChanged();
            // A running session may have asked before this window connected, so the sidebar reads its questions and
            // permission prompts too.
            for (const id of ids) task.spawn(loadForms, id);
            for (const id of ids) task.spawn(loadPermissions, id);
            for (const id of ids) if (!byId.has(id)) task.spawn(trace, id);
        } catch (_) {
            // Unreachable; the next connection reads again.
        }
    }

    /** @param {string} id */
    async function loadForms(id) {
        try {
            const answer = await request("GET", `/api/session/${enc(id)}/form`);
            /** @type {Set<string>} */
            const found = new Set();
            for (const form of (answer && answer.data) || []) if (QUESTION_KINDS.has(String(form.metadata && form.metadata.kind))) found.add(form.id);
            if (found.size > 0) forms.set(id, found);
            else forms.delete(id);
            statusChanged();
        } catch (_) {
            // The next event says.
        }
    }

    /** @param {string} id */
    async function loadPermissions(id) {
        try {
            const answer = await request("GET", `/api/session/${enc(id)}/permission`);
            const list = answer && answer.data;
            /** @type {Set<string>} */
            const found = new Set();
            for (const asked of Array.isArray(list) ? list : []) if (asked && typeof asked.id === "string") found.add(asked.id);
            if (found.size > 0) permissions.set(id, found);
            else permissions.delete(id);
            statusChanged();
        } catch (_) {
            // The next event says.
        }
    }

    /**
     * Notes a background job as the server last described it: running, or done. Returns whether that changed anything.
     * @param {any} job
     */
    function applyJob(job) {
        if (!job || typeof job.id !== "string" || typeof job.sessionID !== "string") return false;
        if (job.status !== "running") return jobs.delete(job.id);
        const known = jobs.get(job.id);
        const what = job.kind === "shell" ? job.command || job.title : job.title || (typeof job.path === "string" ? groups.basename(job.path) : "");
        /** @type {JobEntry} */
        const entry = {
            id: job.id,
            sessionID: job.sessionID,
            kind: String(job.kind),
            title: typeof what === "string" ? what : "",
            started: (job.time && job.time.started) || (known && known.started) || Date.now(),
        };
        jobs.set(job.id, entry);
        if (!byId.has(job.sessionID)) task.spawn(trace, job.sessionID);
        return !known || known.sessionID !== entry.sessionID || known.title !== entry.title || known.started !== entry.started;
    }

    /** Reads the background jobs running now. Their API is experimental: on a server without it, none show. */
    async function loadJobs() {
        try {
            const answer = await request("GET", "/api/experimental/job?status=running");
            jobs.clear();
            for (const job of (answer && answer.data) || []) applyJob(job);
            statusChanged();
        } catch (_) {
            // Unreachable, or a server without background jobs; the next connection reads again.
        }
    }

    /**
     * Stops everything an archived session runs, however it was archived: its agent and the subagents under it that
     * run, then the background jobs they own, such as shell commands. OpenCode's archive stops none of it. The agents
     * stop first, so none starts new work as its jobs stop, and the jobs stop quietly: a job's notice of its own end
     * would wake the archived session's agent again.
     * @param {string} id
     */
    async function stopArchived(id) {
        try {
            const answer = await request("GET", `/api/session/${enc(id)}`);
            const item = answer && answer.data;
            // Restored since, or gone.
            if (!item || !item.time || !item.time.archived) return;
        } catch (_) {
            return;
        }
        const agents = [id].concat(Array.from(running).filter((other) => other !== id && withParents([other]).has(id)));
        await Promise.all(agents.map((other) => request("POST", `/api/session/${enc(other)}/interrupt`).catch(() => undefined)));
        /** @type {Set<string>} */
        const owned = new Set();
        for (const job of jobs.values()) if (withParents([job.sessionID]).has(id)) owned.add(job.id);
        try {
            const answer = await request("GET", `/api/experimental/job?sessionID=${enc(id)}&descendants=true&status=running`);
            for (const job of (answer && answer.data) || []) if (job && typeof job.id === "string") owned.add(job.id);
        } catch (_) {
            // A server without background jobs, or unreachable: the jobs known here still stop.
        }
        let changed = false;
        await Promise.all(
            Array.from(owned, async (job) => {
                try {
                    await request("POST", `/api/experimental/job/${enc(job)}/cancel?quiet=true`);
                    if (jobs.delete(job)) changed = true;
                } catch (_) {
                    // Finished meanwhile, or unreachable.
                }
            }),
        );
        if (changed) statusChanged();
    }

    // ---- Events ------------------------------------------------------------------------------------------------------

    /**
     * Applies one server event. Returns nothing; changes ask the sidebar to draw again.
     * @param {string} type
     * @param {any} data
     */
    function onEvent(type, data) {
        if (!data || typeof data !== "object") return;
        // The server installed, updated or reloaded plugins, such as this one updating itself.
        if (type === "plugin.updated") {
            if (toolOptions.wanted) task.spawn(loadTools);
            return void task.spawn(plugin.check);
        }
        if (type === "rpc.session-groups.changed") {
            if (settings.wanted) task.spawn(loadSettings);
            if (toolOptions.wanted) task.spawn(loadTools);
            return;
        }
        if (type === "experimental.job.updated") {
            if (applyJob(data.info)) statusChanged();
            return;
        }
        const id = data.sessionID;
        if (type === "form.created") {
            const form = data.form;
            if (!form || !QUESTION_KINDS.has(String(form.metadata && form.metadata.kind))) return;
            const set = forms.get(form.sessionID) || new Set();
            set.add(form.id);
            forms.set(form.sessionID, set);
            if (!byId.has(form.sessionID)) task.spawn(trace, form.sessionID);
            return statusChanged();
        }
        if (type === "form.replied" || type === "form.cancelled") {
            const set = forms.get(id);
            if (!set || !set.delete(data.id)) return;
            if (set.size === 0) forms.delete(id);
            return statusChanged();
        }
        if (type === "permission.asked") {
            if (typeof id !== "string" || typeof data.id !== "string") return;
            const set = permissions.get(id) || new Set();
            set.add(data.id);
            permissions.set(id, set);
            if (!byId.has(id)) task.spawn(trace, id);
            return statusChanged();
        }
        if (type === "permission.replied") {
            const set = permissions.get(id);
            if (!set || !set.delete(data.requestID)) return;
            if (set.size === 0) permissions.delete(id);
            return statusChanged();
        }
        if (typeof id !== "string") return;
        const tracked = sessions.wanted;
        switch (type) {
            case "session.created":
                if (data.parentID) {
                    hasSubagents.set(data.parentID, true);
                    if (loadedSubagents.has(data.parentID) || expanded.has(data.parentID) || expandedInUnread.has(data.parentID)) {
                        const now = Date.now();
                        subById.set(id, {
                            id,
                            parentID: data.parentID,
                            title: titleOf(data.title),
                            directory: (data.location && data.location.directory) || "",
                            created: now,
                            updated: now,
                        });
                    }
                    subChanged();
                } else if (tracked) task.spawn(refreshOne, id);
                return;
            case "session.renamed":
                patch(id, { title: titleOf(data.title) });
                return patchSub(id, { title: titleOf(data.title) });
            case "session.metadata.updated":
                return patch(id, { group: groups.readGroup(data.metadata) });
            case "session.archived":
                task.spawn(stopArchived, id);
                if (tracked) task.spawn(refreshOne, id);
                return;
            case "session.unarchived":
                return patch(id, { archived: undefined });
            case "session.moved": {
                const directory = data.location && data.location.directory;
                if (!directory) return;
                patch(id, { directory });
                return patchSub(id, { directory });
            }
            case "session.deleted":
                if (byId.delete(id)) notify();
                running.delete(id);
                forms.delete(id);
                permissions.delete(id);
                for (const job of Array.from(jobs.values())) if (job.sessionID === id) jobs.delete(job.id);
                return forgetSub(id);
            // These add to a session without starting a run.
            case "session.shell.started":
            case "session.synthetic":
            case "session.skill.activated":
            case "session.inbox.enqueued":
                return used(id);
            case "session.execution.started": {
                running.add(id);
                const entry = byId.get(id);
                if (entry) patch(id, { updated: Math.max(entry.updated, Date.now()), empty: false });
                else if (!subById.has(id)) task.spawn(trace, id);
                touchSub(id);
                return statusChanged();
            }
            case "session.execution.succeeded":
            case "session.execution.failed":
            case "session.execution.interrupted": {
                running.delete(id);
                forms.delete(id);
                permissions.delete(id);
                touchSub(id);
                statusChanged();
                if (type === "session.execution.interrupted" && data.reason === "shutdown") return;
                // Unread: the session went idle after the user last viewed it. The server has the time it went idle.
                const entry = byId.get(id);
                if (entry) patch(id, { failed: type === "session.execution.failed", updated: Math.max(entry.updated, Date.now()) });
                if (tracked) task.spawn(refreshOne, id);
                return;
            }
            case "session.viewed": {
                const entry = byId.get(id);
                if (entry) patch(id, { viewed: latest(entry.viewed, data.idle) });
                return;
            }
        }
    }

    // ---- Connection ----------------------------------------------------------------------------------------------------

    function connected() {
        return !!info && info.state === "ready";
    }

    /** Whether a newer version of the plugin is out for this server, and installing it. */
    const plugin = createPluginStatus({ request, rpc, connected, notify });

    /** Loads what's wanted once the server is reachable, and again each time its connection comes back. */
    function connect() {
        task.spawn(loadStatus);
        task.spawn(plugin.check);
        if (sessions.wanted) task.spawn(loadSessions);
        if (settings.wanted) task.spawn(loadSettings);
        if (toolOptions.wanted) task.spawn(loadTools);
        subagents.refresh();
    }

    // ---- Changes the sidebar makes -----------------------------------------------------------------------------------

    const writer = {
        /** Writes the group into the session's metadata, keeping every other metadata key. @param {string} id @param {string | undefined} group */
        async setGroup(id, group) {
            const answer = await request("GET", `/api/session/${enc(id)}`);
            const metadata = answer && answer.data ? answer.data.metadata : undefined;
            await request("PATCH", `/api/session/${enc(id)}`, { metadata: groups.writeGroup(metadata, group) });
        },
        /** @param {string} id @param {string} title */
        async rename(id, title) {
            await request("PATCH", `/api/session/${enc(id)}`, { title });
        },
        /** @param {string} id @param {boolean} archived */
        async setArchived(id, archived) {
            await request("PATCH", `/api/session/${enc(id)}`, { archived });
        },
        /** Marks the session seen as it was when it went idle at `idle`. @param {string} id @param {number} idle */
        async view(id, idle) {
            await request("POST", `/api/session/${enc(id)}/view`, { idle });
        },
        /** Deletes the session with its messages and subagent sessions. @param {string} id */
        async remove(id) {
            await request("DELETE", `/api/session/${enc(id)}`);
        },
        /** Stops a background job, such as a shell command; its event then takes it off the list. @param {string} id */
        async stopJob(id) {
            await request("POST", `/api/experimental/job/${enc(id)}/cancel`);
        },
        /**
         * Creates an empty session; resolves its id.
         * @param {{ directory: string, group?: string, model?: { providerID: string, id: string, variant?: string } }} input
         * @returns {Promise<string>}
         */
        async create(input) {
            /** @type {Record<string, any>} */
            const body = { location: { directory: input.directory } };
            if (input.model) body.model = input.model;
            if (input.group) body.metadata = groups.writeGroup(undefined, input.group);
            const answer = await request("POST", "/api/session", body);
            const created = answer && answer.data;
            if (created) byId.set(created.id, toEntry(created));
            notify();
            return created.id;
        },
    };

    /** Starts loading on first use; resolves once the first load finished or failed. @returns {Promise<void>} */
    function ensureSessions() {
        if (!sessions.wanted) {
            sessions.wanted = true;
            if (connected()) task.spawn(loadSessions);
        }
        if (sessions.status === "ready" || sessions.status === "error") return Promise.resolve();
        return sessions.waiters.wait();
    }

    return {
        key,
        builtin,
        /** @param {ServerInfo | undefined} next */
        setInfo(next) {
            const was = connected();
            info = next;
            if (!was && connected()) connect();
        },
        name: () => (info && info.name) || (builtin ? "This Mac" : key),
        /** Its paths are this machine's paths, so the folder picker can choose its folders. */
        local: () => !!info && info.isLocal,
        connected,
        index: {
            status: () => sessions.status,
            refreshing: () => sessions.refreshing,
            error: () => sessions.error,
            entries: () => Array.from(byId.values()),
            /** @param {string} id */
            get: (id) => byId.get(id),
            patch,
            /** @param {string} id */
            remove(id) {
                if (byId.delete(id)) notify();
            },
            ensure: ensureSessions,
            /** Loads every session again, to pick up activity that changed their order. */
            refresh() {
                if (!sessions.wanted) return void ensureSessions();
                if (connected() && !sessions.refreshing && sessions.status !== "loading") task.spawn(loadSessions);
            },
        },
        subagents,
        settings: groupSettings,
        tools,
        plugin,
        writer,
        working,
        asking,
        background,
        jobsOf,
        /** Sessions running on the server, as its events say. */
        running: () => running,
        onEvent,
        /** Something was said or done in the session, beyond picking its agent, model or folder. @param {string} id */
        async hasContent(id) {
            const page = await request("GET", `/api/session/${enc(id)}/message?limit=${CONTENT_PAGE}`);
            return !!(page.cursor && page.cursor.next) || page.data.some((/** @type {any} */ message) => !SETUP_MESSAGES.has(message.type));
        },
    };
}

module.exports = { createServer, MAX_DEPTH, MISSING_MESSAGE };
