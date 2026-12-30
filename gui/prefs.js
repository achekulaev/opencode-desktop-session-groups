// The sidebar's own state, saved with the app: which groups are collapsed or pinned, the order the user dragged them
// into, which sessions the user marked unread, and how the section looks. Every window shares one copy.

const { UNGROUPED, UNREAD, GROUP_SORTS } = require("./groups");

/**
 * The section's height when the user hasn't dragged it yet, the least and most it takes, and the most rows push it
 * down to. The app doesn't say how tall the sidebar is: rows that push the line under the list below the window leave
 * the list as tall as its rows, with nothing to scroll and its last rows out of sight.
 */
const HEIGHT = Object.freeze({ initial: 360, min: 120, max: 1200, grow: 600 });

/** How many minutes a session you read stays in the Unread group once you leave it, as Unread grace period offers. */
const GRACE_MINUTES = Object.freeze([15, 5, 1, 0]);

/**
 * @typedef {object} ServerPrefsValue
 * @property {string[]} collapsed Collapsed group paths, `UNGROUPED` for the Ungrouped section and `UNREAD` for the
 *   Unread group. The Archive view's keys have a prefix, so it keeps its own fold of the same tree.
 * @property {string[]} unread Sessions the user marked unread here. Opening one clears its mark.
 * @property {string[]} pinned Pinned group paths: each list of groups shows them first.
 * @property {string[]} arranged Group paths in the order the user dragged them into, for Sort groups by's manual
 *   orders. Only siblings' places among each other count. Empty until a manual order is first picked.
 */

/**
 * @typedef {object} PrefsValue
 * @property {string[]} collapsed The app's own server's collapsed group paths, `UNGROUPED` and `UNREAD`.
 * @property {string[]} unread Sessions of the app's own server the user marked unread here.
 * @property {string[]} pinned The app's own server's pinned group paths.
 * @property {string[]} arranged The app's own server's manual order of groups.
 * @property {boolean} showArchived The Archive view is open instead of the active list.
 * @property {boolean} showUnread The active list starts each server's groups with the Unread group: the sessions that
 *   run, are unread or wait for an answer.
 * @property {number} unreadGrace How many minutes a session you read stays in the Unread group once you leave it, one
 *   of `GRACE_MINUTES`. 0 takes it out as you leave it.
 * @property {boolean} syncAnimations Spinners, sweeps and pulses each move in step with the others of their kind.
 * @property {import("./groups").GroupSort} groupSort The order every list of groups is in, on every server: top-level
 *   groups and the subgroups in each group. By name A to Z unless the user picked another.
 * @property {Record<string, ServerPrefsValue>} servers Every other server's collapsed groups, unread marks, pinned
 *   groups and manual order, by key.
 * @property {string[]} collapsedServers Server sections shown collapsed, by key, while the section lists several.
 * @property {number} height The most the section's list takes, in points, before it scrolls.
 * @property {string} seenUpdate The newer version of the plugin the ⋮ menu showed last, by `updateKey`, so the ⋮ button's
 *   dot shows once for each.
 * @property {{ from: string, at: number } | null} pendingUpdate The app's own server is updating the plugin from the
 *   version `from`, since `at`. The copy that loads after the update says it's done.
 */

/** @returns {PrefsValue} */
const initialPrefs = () => ({
    collapsed: [],
    unread: [],
    pinned: [],
    arranged: [],
    showArchived: false,
    showUnread: false,
    unreadGrace: 5,
    syncAnimations: false,
    groupSort: /** @type {import("./groups").GroupSort} */ ("name-az"),
    servers: {},
    collapsedServers: [],
    height: HEIGHT.initial,
    seenUpdate: "",
    pendingUpdate: null,
});

const strings = (/** @type {unknown} */ value) => (Array.isArray(value) ? value.filter((item) => typeof item === "string") : []);

/** A saved value with every field in place, whatever an older version saved. @param {any} value @returns {PrefsValue} */
function normalize(value) {
    const base = initialPrefs();
    if (!value || typeof value !== "object") return base;
    /** @type {Record<string, ServerPrefsValue>} */
    const servers = {};
    if (value.servers && typeof value.servers === "object")
        for (const key of Object.keys(value.servers)) {
            const entry = value.servers[key];
            servers[key] = {
                collapsed: strings(entry && entry.collapsed),
                unread: strings(entry && entry.unread),
                pinned: strings(entry && entry.pinned),
                arranged: strings(entry && entry.arranged),
            };
        }
    const height = typeof value.height === "number" && isFinite(value.height) ? value.height : base.height;
    const pending = value.pendingUpdate;
    return {
        collapsed: strings(value.collapsed),
        unread: strings(value.unread),
        pinned: strings(value.pinned),
        arranged: strings(value.arranged),
        showArchived: value.showArchived === true,
        showUnread: value.showUnread === true,
        unreadGrace: GRACE_MINUTES.includes(value.unreadGrace) ? value.unreadGrace : base.unreadGrace,
        syncAnimations: value.syncAnimations === true,
        groupSort: GROUP_SORTS.includes(value.groupSort) ? value.groupSort : base.groupSort,
        servers,
        collapsedServers: strings(value.collapsedServers),
        height: Math.min(HEIGHT.max, Math.max(HEIGHT.min, Math.round(height))),
        seenUpdate: typeof value.seenUpdate === "string" ? value.seenUpdate : "",
        pendingUpdate:
            pending && typeof pending === "object" && typeof pending.from === "string" && typeof pending.at === "number"
                ? { from: pending.from, at: pending.at }
                : null,
    };
}

/**
 * @typedef {object} Prefs
 * @property {() => PrefsValue} get
 * @property {(mutate: (draft: PrefsValue) => void) => void} update
 * @property {() => number} version Changes with every update: put it in a memo's version.
 */

/** The prefs the app saves for the plugin. @param {StoreService} Store @param {() => void} notify @returns {Prefs} */
function createStoredPrefs(Store, notify) {
    const stored = Store.Value("prefs", initialPrefs());
    /** @type {{ version: number, value: PrefsValue }} */
    let cache = { version: -1, value: initialPrefs() };
    const get = () => {
        const version = stored.Version();
        if (cache.version !== version) cache = { version, value: normalize(stored.Get()) };
        return cache.value;
    };
    // Another window changed them.
    stored.Changed.Connect(() => notify());
    return {
        get,
        update(mutate) {
            const draft = normalize(get());
            mutate(draft);
            stored.Set(draft);
            notify();
        },
        version: () => stored.Version(),
    };
}

/** Prefs kept in memory only, as demo mode keeps them. @param {PrefsValue} initial @param {() => void} notify @returns {Prefs & { set: (next: PrefsValue) => void }} */
function createMemoryPrefs(initial, notify) {
    let value = normalize(initial);
    let version = 0;
    return {
        get: () => value,
        update(mutate) {
            const draft = normalize(value);
            mutate(draft);
            value = draft;
            version++;
            notify();
        },
        set(next) {
            value = normalize(next);
            version++;
            notify();
        },
        version: () => version,
    };
}

/**
 * @typedef {object} ServerPrefs
 * @property {() => string[]} collapsed
 * @property {() => string[]} unread
 * @property {() => string[]} pinned
 * @property {() => string[]} arranged
 * @property {(mutate: (draft: ServerPrefsValue) => void) => void} update
 */

/**
 * One server's collapsed groups, unread marks, pinned groups and manual order. The app's own server keeps them at the
 * top level.
 * @param {Prefs} prefs
 * @param {string} key
 * @param {boolean} builtin
 * @returns {ServerPrefs}
 */
function serverPrefs(prefs, key, builtin) {
    if (builtin)
        return {
            collapsed: () => prefs.get().collapsed,
            unread: () => prefs.get().unread,
            pinned: () => prefs.get().pinned,
            arranged: () => prefs.get().arranged,
            update: (mutate) => prefs.update((draft) => mutate(draft)),
        };
    /** @type {string[]} */
    const none = [];
    /** @param {keyof ServerPrefsValue} field */
    const read = (field) => () => {
        const entry = prefs.get().servers[key];
        return entry ? entry[field] : none;
    };
    return {
        collapsed: read("collapsed"),
        unread: read("unread"),
        pinned: read("pinned"),
        arranged: read("arranged"),
        update: (mutate) =>
            prefs.update((draft) => {
                const entry = draft.servers[key] || (draft.servers[key] = { collapsed: [], unread: [], pinned: [], arranged: [] });
                mutate(entry);
                if (entry.collapsed.length === 0 && entry.unread.length === 0 && entry.pinned.length === 0 && entry.arranged.length === 0)
                    delete draft.servers[key];
            }),
    };
}

module.exports = { HEIGHT, GRACE_MINUTES, UNGROUPED, UNREAD, initialPrefs, normalize, createStoredPrefs, createMemoryPrefs, serverPrefs };
