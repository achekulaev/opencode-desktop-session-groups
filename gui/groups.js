// What the section knows about groups and sessions, with no host calls: shared by the sidebar, the dialogs, the demo
// and the checks `npm test` runs in Node.

/** The session metadata key that holds a session's group: `{ "session-groups": { "group": "Work/Client" } }`. */
const METADATA_KEY = "session-groups";

/** Where the plugin kept a session's group before groups were called folders: `{ "folder": "…" }`. */
const LEGACY_METADATA_KEY = "session-folders";

/** The Ungrouped section's key among collapsed groups; no group path can contain a NUL. */
const UNGROUPED = "\u0000ungrouped";

/** The Unread group's key among collapsed groups. */
const UNREAD = "\u0000unread";

/** The most text a group's context may hold. */
const MAX_CONTEXT_LENGTH = 100000;

/**
 * @typedef {object} SessionEntry
 * @property {string} id
 * @property {string} title
 * @property {string} directory
 * @property {number} updated The last activity: a run starting or finishing, else creation. See `activityTime`.
 * @property {number} [archived]
 * @property {number} [idle] When the session last went idle.
 * @property {number} [viewed] The idle time the user last saw.
 * @property {boolean} [failed] The last run failed.
 * @property {boolean} [empty] Nothing happened in it yet: it never ran, and it's not a fork of another session.
 * @property {{ providerID: string, id: string, variant?: string }} [model] The model the session last used.
 * @property {string} [group]
 */

/**
 * @typedef {object} GroupNode
 * @property {string} path
 * @property {string} name
 * @property {GroupNode[]} groups
 * @property {SessionEntry[]} sessions
 * @property {number} count Sessions in this group and every subgroup under it.
 * @property {number} latest The newest activity (`updated`) of those sessions; 0 while it holds none.
 * @property {boolean} active One of those sessions goes on now, as `buildTree`'s `active` says.
 * @property {boolean} pinned The user pinned it: it's listed before the groups next to it that aren't, whatever the sort.
 */

/**
 * The order groups are listed in, each list of them on its own: by name, A to Z or Z to A, by their latest session
 * activity, the most recent first (`recent`) or the oldest first (`oldest`), or in the order the user dragged them
 * into, with new groups at the top (`manual-top`) or the bottom (`manual-bottom`). By activity, a group where
 * something goes on now counts as the most recent.
 * @typedef {"name-az" | "name-za" | "recent" | "oldest" | "manual-top" | "manual-bottom"} GroupSort
 */

/** Every order groups can be listed in, as Sort groups by offers them. @type {readonly GroupSort[]} */
const GROUP_SORTS = Object.freeze(/** @type {GroupSort[]} */ (["name-az", "name-za", "recent", "oldest", "manual-top", "manual-bottom"]));

/** Groups are in the order the user dragged them into. @param {GroupSort | undefined} sort */
const isManual = (sort) => sort === "manual-top" || sort === "manual-bottom";

/** Finished since the user last looked at it, as the app decides it. @param {SessionEntry} entry */
const isUnread = (entry) => entry.idle !== undefined && (entry.viewed === undefined || entry.idle > entry.viewed);

/**
 * When a session last did something: a run started or finished, else when it was created. The server's own
 * `updated` time also moves for background changes, such as renames and group moves.
 * @param {{ created: number, busy?: number, idle?: number }} time
 */
const activityTime = (time) => Math.max(time.busy || 0, time.idle || 0) || time.created;

/**
 * Subagents' order: the last to do something first, then the last to start.
 * @param {{ id: string, created: number, updated: number }} a @param {{ id: string, created: number, updated: number }} b
 */
const newestFirst = (a, b) => b.updated - a.updated || b.created - a.created || a.id.localeCompare(b.id);

/** @param {string} a @param {string} b */
const compareNames = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

/** Trims each `/`-separated segment and drops empty ones; undefined when nothing is left. @param {string} input */
function normalizePath(input) {
    const parts = input
        .split("/")
        .map((part) => part.trim())
        .filter((part) => part.length > 0);
    return parts.length > 0 ? parts.join("/") : undefined;
}

/** @param {string} path */
function parentOf(path) {
    const index = path.lastIndexOf("/");
    return index < 0 ? undefined : path.slice(0, index);
}

/** @param {string} path */
const nameOf = (path) => path.slice(path.lastIndexOf("/") + 1);

/** @param {string | undefined} parent @param {string} name */
const joinPath = (parent, name) => (parent ? `${parent}/${name}` : name);

/** The path is the root itself or a subgroup under it. @param {string} path @param {string} root */
const within = (path, root) => path === root || path.startsWith(`${root}/`);

/** Moves a path that is `within(path, from)` under `to`. @param {string} path @param {string} from @param {string} to */
const rebase = (path, from, to) => to + path.slice(from.length);

/** @param {string} path */
const displayPath = (path) => path.split("/").join(" / ");

/** The last part of a folder's path. @param {string} path */
function basename(path) {
    const parts = path.replace(/\/+$/, "").split("/");
    return parts[parts.length - 1] || path;
}

/** A folder with the user's home shown as `~`. @param {string} directory @param {string | undefined} home */
const shortFolder = (directory, home) =>
    home && (directory === home || directory.startsWith(`${home}/`)) ? `~${directory.slice(home.length)}` : directory;

/** Expands a leading `~` to the user's home folder. @param {string} directory @param {string} home */
const expandHome = (directory, home) =>
    directory === "~" ? home : directory.startsWith("~/") ? `${home}${directory.slice(1)}` : directory;

/** An error's message: an `Error`'s, or a server answer's `{ message }`. @param {unknown} error */
function errorMessage(error) {
    if (error instanceof Error) return error.message;
    const text = error && typeof error === "object" ? /** @type {{ message?: unknown }} */ (error).message : undefined;
    return typeof text === "string" ? text : String(error);
}

/**
 * Where a new session in a group starts: the group's default folder, else its nearest parent group's, else the
 * user's home folder. Ungrouped (`undefined`) always starts at home.
 * @param {Map<string, string>} defaults
 * @param {string | undefined} group
 * @param {string} home
 * @returns {{ directory: string, from?: string }}
 */
function resolveFolder(defaults, group, home) {
    for (let current = group; current; current = parentOf(current)) {
        const directory = defaults.get(current);
        if (directory) return { directory, from: current };
    }
    return { directory: home };
}

/**
 * The context the group and its parent groups give their sessions, outermost group first.
 * @param {Map<string, string>} contexts
 * @param {string | undefined} group
 */
function contextChain(contexts, group) {
    /** @type {{ path: string, text: string }[]} */
    const chain = [];
    for (let current = group; current; current = parentOf(current)) {
        const text = contexts.get(current);
        if (text) chain.unshift({ path: current, text });
    }
    return chain;
}

/** Every path with all of its ancestors. @param {Iterable<string>} paths */
function withAncestors(paths) {
    /** @type {Set<string>} */
    const all = new Set();
    for (const path of paths) {
        let current = /** @type {string | undefined} */ (path);
        while (current && !all.has(current)) {
            all.add(current);
            current = parentOf(current);
        }
    }
    return all;
}

/**
 * The archived group that hides the path: the outermost of the path and its parent groups that's archived.
 * @param {Set<string>} archived
 * @param {string} path
 */
function archivedBy(archived, path) {
    /** @type {string | undefined} */
    let found;
    for (let current = /** @type {string | undefined} */ (path); current; current = parentOf(current))
        if (archived.has(current)) found = current;
    return found;
}

/**
 * What brings a group back from the archive: clearing its own mark and its parent groups'. A parent group that comes
 * back this way keeps its other subgroups archived, so only the path and the groups above it show again. `known` is
 * every group there is.
 * @param {Set<string>} archived
 * @param {Iterable<string>} known
 * @param {string} path
 * @returns {{ archive: string[], restore: string[] }}
 */
function restoreChanges(archived, known, path) {
    const all = withAncestors(known);
    const line = withAncestors([path]);
    /** @type {string[]} */
    const archive = [];
    /** @type {string[]} */
    const restore = [];
    for (const group of line) {
        if (!archived.has(group)) continue;
        restore.push(group);
        if (group === path) continue;
        for (const child of all) if (parentOf(child) === group && !line.has(child) && !archived.has(child)) archive.push(child);
    }
    return { archive, restore };
}

/** @param {unknown} metadata @param {string} key @param {string} name */
function field(metadata, key, name) {
    if (!metadata || typeof metadata !== "object") return undefined;
    const value = /** @type {Record<string, unknown>} */ (metadata)[key];
    if (!value || typeof value !== "object") return undefined;
    const path = /** @type {Record<string, unknown>} */ (value)[name];
    return typeof path === "string" ? normalizePath(path) : undefined;
}

/** The session's group, also from where it was kept before groups were called folders. @param {unknown} metadata */
const readGroup = (metadata) => field(metadata, METADATA_KEY, "group") || field(metadata, LEGACY_METADATA_KEY, "folder");

/**
 * The session's metadata with its group set, or removed when `group` is undefined. Other keys are kept.
 * @param {Record<string, unknown> | undefined} metadata
 * @param {string | undefined} group
 */
function writeGroup(metadata, group) {
    /** @type {Record<string, unknown>} */
    const next = Object.assign({}, metadata);
    delete next[LEGACY_METADATA_KEY];
    if (group) next[METADATA_KEY] = { group };
    else delete next[METADATA_KEY];
    return next;
}

/**
 * Where a group comes in a manual order: its place in `arranged`, the paths in the order the user put them in. Only
 * siblings are compared, so only their places among each other count. A group not in it yet is new: it comes before
 * them all under `manual-top`, after them all under `manual-bottom`.
 * @param {readonly string[]} arranged @param {GroupSort | undefined} sort @returns {(path: string) => number}
 */
function manualRank(arranged, sort) {
    /** @type {Map<string, number>} */
    const at = new Map();
    arranged.forEach((path, index) => {
        if (!at.has(path)) at.set(path, index);
    });
    const fresh = sort === "manual-top" ? -1 : arranged.length;
    return (path) => {
        const index = at.get(path);
        return index === undefined ? fresh : index;
    };
}

/**
 * How to order a list of sibling groups. By activity, groups where something goes on now come first under `recent`
 * and last under `oldest`, then the rest by their latest activity. Groups that hold no session come after all of
 * them, and groups with the same time, empty ones too, are in name order. In a manual order, they're as `arranged`
 * has them, and new ones in name order.
 * @param {GroupSort | undefined} sort
 * @param {readonly string[]} [arranged]
 * @returns {(a: GroupNode, b: GroupNode) => number}
 */
function sortOrder(sort, arranged) {
    /** @param {GroupNode} a @param {GroupNode} b */
    const byName = (a, b) => compareNames(a.name, b.name);
    if (isManual(sort)) {
        const rank = manualRank(arranged || [], sort);
        return (a, b) => rank(a.path) - rank(b.path) || byName(a, b);
    }
    if (sort === "name-za") return (a, b) => byName(b, a);
    if (sort !== "recent" && sort !== "oldest") return byName;
    const sign = sort === "recent" ? 1 : -1;
    return (a, b) =>
        Number(a.count === 0) - Number(b.count === 0) ||
        sign * (Number(b.active) - Number(a.active)) ||
        sign * (b.latest - a.latest) ||
        byName(a, b);
}

/**
 * How to order a list of sibling groups: the pinned ones first, then the rest, each as `sort` says.
 * @param {GroupSort | undefined} sort
 * @param {readonly string[]} [arranged]
 * @returns {(a: GroupNode, b: GroupNode) => number}
 */
function groupOrder(sort, arranged) {
    const order = sortOrder(sort, arranged);
    return (a, b) => Number(b.pinned) - Number(a.pinned) || order(a, b);
}

/**
 * Sibling groups by path, in their manual order: the pinned ones first, then the others, each as `arranged` has
 * them, with new ones at the top or the bottom as `sort` says, in name order.
 * @param {readonly string[]} paths @param {readonly string[]} arranged @param {GroupSort} sort @param {(path: string) => boolean} pinned
 */
function arrangeList(paths, arranged, sort, pinned) {
    const rank = manualRank(arranged, sort);
    return paths
        .slice()
        .sort((a, b) => Number(pinned(b)) - Number(pinned(a)) || rank(a) - rank(b) || compareNames(nameOf(a), nameOf(b)));
}

/** The pinned ones first, each part in the order it was in. @param {string[]} list @param {(path: string) => boolean} pinned */
const pinnedFirst = (list, pinned) => list.filter(pinned).concat(list.filter((path) => !pinned(path)));

/**
 * A list of sibling groups, in the order shown, with `from` dropped onto `to`: above it (`before`), below it
 * (`after`), or in its place (`inside`), which is below it when `from` comes from above. Without `to`, it goes last,
 * as dropped onto Ungrouped. A group stays among the pinned ones or among the others, whichever it's in, so dropped
 * beyond them it goes as far as it can. Undefined when nothing moves.
 * @param {string[]} list @param {string} from @param {string | undefined} to @param {string | undefined} placement
 * @param {(path: string) => boolean} pinned
 */
function moveGroup(list, from, to, placement, pinned) {
    const start = list.indexOf(from);
    const target = to === undefined ? list.length : list.indexOf(to);
    if (start < 0 || target < 0 || from === to) return undefined;
    const rest = list.filter((path) => path !== from);
    const after = placement === "after" || (placement === "inside" && start < target);
    const at = to === undefined ? rest.length : rest.indexOf(to) + (after ? 1 : 0);
    rest.splice(at, 0, from);
    const next = pinnedFirst(rest, pinned);
    return next.every((path, index) => path === list[index]) ? undefined : next;
}

/**
 * A list of sibling groups, in the order shown, as pinning `path` or unpinning it leaves it: right after the other
 * pinned ones either way, so pinned it's the last of them, and unpinned the first of the others. `pinned` says which
 * are pinned before the change.
 * @param {string[]} list @param {string} path @param {(path: string) => boolean} pinned
 */
function pinMove(list, path, pinned) {
    const rest = list.filter((item) => item !== path);
    rest.splice(rest.filter(pinned).length, 0, path);
    return rest;
}

/**
 * A manual order with the list of groups in `parent`, Ungrouped's top level when undefined, as given. Only siblings'
 * places among each other count, so the list goes at the end.
 * @param {readonly string[]} arranged @param {string | undefined} parent @param {string[]} list
 */
const withSiblings = (arranged, parent, list) => arranged.filter((path) => parentOf(path) !== parent).concat(list);

/** Every group in the tree, each before its subgroups, by path. @param {GroupNode[]} nodes @returns {string[]} */
const flatPaths = (nodes) => nodes.flatMap((node) => [node.path, ...flatPaths(node.groups)]);

/**
 * Builds the group tree from the known group paths and the sessions to show. With `prune`, groups that hold no
 * session are dropped unless `keep` says otherwise, as while searching. Groups are listed as `sort` says, by name A to
 * Z unless it says otherwise, with the ones `pinned` says before the others in each list; only the sessions given
 * count for their activity, and `active` says which of them go on now. A manual order takes their places from
 * `arranged`. Sessions sort by `rank`, lowest first, then by their last activity, newest first.
 * @param {Iterable<string>} groupPaths
 * @param {SessionEntry[]} sessions
 * @param {{ prune?: boolean, keep?: (path: string) => boolean, rank?: (session: SessionEntry) => number, sort?: GroupSort, active?: (session: SessionEntry) => boolean, pinned?: (path: string) => boolean, arranged?: readonly string[] }} [options]
 * @returns {{ roots: GroupNode[], ungrouped: SessionEntry[] }}
 */
function buildTree(groupPaths, sessions, options) {
    const opts = options || {};
    /** @type {Map<string, GroupNode>} */
    const nodes = new Map();
    /** @type {string[]} */
    const named = [];
    for (const path of groupPaths) named.push(path);
    for (const session of sessions) if (session.group) named.push(session.group);
    for (const path of withAncestors(named))
        nodes.set(path, {
            path,
            name: nameOf(path),
            groups: [],
            sessions: [],
            count: 0,
            latest: 0,
            active: false,
            pinned: !!opts.pinned && opts.pinned(path),
        });

    /** @type {GroupNode[]} */
    const roots = [];
    for (const node of nodes.values()) {
        const parent = parentOf(node.path);
        const parentNode = parent ? nodes.get(parent) : undefined;
        if (parentNode) parentNode.groups.push(node);
        else roots.push(node);
    }

    /** @type {SessionEntry[]} */
    const ungrouped = [];
    for (const session of sessions) {
        const node = session.group ? nodes.get(session.group) : undefined;
        if (node) node.sessions.push(session);
        else ungrouped.push(session);
    }

    /** @type {Map<string, number>} */
    const ranks = new Map();
    for (const session of sessions) ranks.set(session.id, opts.rank ? opts.rank(session) : 0);
    /** @param {SessionEntry} a @param {SessionEntry} b */
    const byOrder = (a, b) => (ranks.get(a.id) || 0) - (ranks.get(b.id) || 0) || b.updated - a.updated;
    const order = groupOrder(opts.sort, opts.arranged);
    /** @param {GroupNode[]} list @returns {GroupNode[]} */
    const finish = (list) => {
        for (const node of list) {
            const kept = finish(node.groups);
            node.groups.splice(0, node.groups.length, ...kept);
            node.sessions.sort(byOrder);
            node.count = node.sessions.length + node.groups.reduce((sum, child) => sum + child.count, 0);
            node.latest = node.groups.reduce(
                (latest, child) => Math.max(latest, child.latest),
                node.sessions.reduce((latest, entry) => Math.max(latest, entry.updated), 0),
            );
            node.active = node.groups.some((child) => child.active) || (!!opts.active && node.sessions.some(opts.active));
        }
        list.sort(order);
        if (!opts.prune) return list;
        return list.filter((node) => node.count > 0 || (opts.keep && opts.keep(node.path)) || node.groups.length > 0);
    };

    ungrouped.sort(byOrder);
    return { roots: finish(roots), ungrouped };
}

/** "1 session", "2 sessions". @param {number} count @param {string} one @param {string} other */
const plural = (count, one, other) => `${count} ${count === 1 ? one : other}`;

module.exports = {
    METADATA_KEY,
    UNGROUPED,
    UNREAD,
    MAX_CONTEXT_LENGTH,
    GROUP_SORTS,
    isManual,
    isUnread,
    activityTime,
    newestFirst,
    compareNames,
    normalizePath,
    parentOf,
    nameOf,
    joinPath,
    within,
    rebase,
    displayPath,
    basename,
    shortFolder,
    expandHome,
    errorMessage,
    resolveFolder,
    contextChain,
    withAncestors,
    archivedBy,
    restoreChanges,
    readGroup,
    writeGroup,
    buildTree,
    arrangeList,
    moveGroup,
    pinMove,
    withSiblings,
    flatPaths,
    plural,
};
