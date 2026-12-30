// The Session groups section of the left sidebar: a search field and buttons, then each server's groups and sessions
// as the rows of one list, which scrolls within a height the user drags. And the group button in the session header.

const ui = require("@opencode/ui");
const groups = require("./groups");
const { UNGROUPED, UNREAD, HEIGHT, GRACE_MINUTES } = require("./prefs");
const { MAX_DEPTH } = require("./server");
const { PAGE_ID: SETTINGS_PAGE } = require("./settings");

/** A row's height, as the app's own sidebar rows. */
const ROW = 28;
/**
 * The space above each row but the first. The row holds it, not the list, so it goes with a row the app animates out
 * as a group collapses, instead of the rows under it jumping up once the row is gone.
 */
const GAP = 2;
/** Groups and sessions step in this much per level, so a session's status sits where a subgroup's folder would. */
const INDENT = 16;
/** A line about a server's section, such as the plugin missing there. */
const NOTE = 34;
/** A message in place of rows, such as how to make the first group. */
const MESSAGE = 52;
/** The rule between server sections. */
const SEPARATOR = 9;
const MINUTE = 60000;
const DAY = 24 * 60 * MINUTE;
const WEEK = 7 * DAY;
/** How long typing pauses before the search asks the servers for matching subagents, in seconds. */
const SEARCH_DELAY = 0.25;
const SEARCH_KEY = "sg-search";
/** The toolbar's ⋮ button, which its menu opens beside. */
const MORE_KEY = "sg-more";
/** The Unread group's icon, also on Show Unread in the ⋮ menu. */
const UNREAD_ICON = "notifications";
/** Update Session groups, in the ⋮ menu and a server's menu. */
const UPDATE_ICON = "arrow-down-to-line";
/** Sort groups by, in the ⋮ menu: the app's ⌃⌄. Desktop 2.6.7 draws no icon on an item with a submenu, though. */
const SORT_ICON = "chevron-grabber-vertical";
/** What Sort groups by calls each order groups can be listed in. @type {Record<import("./groups").GroupSort, string>} */
const SORT_TITLES = Object.freeze({
    "name-az": "Name (A–Z)",
    "name-za": "Name (Z–A)",
    recent: "Recent activity",
    oldest: "Oldest activity",
    "manual-top": "Manual (new on top)",
    "manual-bottom": "Manual (new at bottom)",
});
/** What a group's drag handle carries: this, then the group's path. A session's carries its id. */
const GROUP_DRAG = "group\n";
/** Keys the Archive view folds its groups and servers with start with this, apart from the active list's. */
const ARCHIVE_KEY = "\u0000archive";

/**
 * The version is `wanted` or newer, as `2.7.0` and `2.7.0-beta.1` are 2.7.0 or newer. False when it's unknown.
 * @param {string | undefined} version @param {string} wanted
 */
function versionAtLeast(version, wanted) {
    const parts = (/** @type {string} */ text) => (text.match(/^\d+(\.\d+)*/) || [""])[0].split(".").map(Number);
    if (!version || !/^\d/.test(version)) return false;
    const have = parts(version);
    const need = parts(wanted);
    for (let at = 0; at < need.length; at++) {
        const part = have[at] || 0;
        if (part !== need[at]) return part > need[at];
    }
    return true;
}

const FRAME = Object.freeze({
    direction: "row",
    w: "full",
    h: ROW,
    // Lines a top-level row's icon up with the app's own sidebar icons over the section, New session and the rest,
    // centre to centre (measured 2026-12-30, Desktop 2.7.0).
    pl: 9,
    pr: 6,
    gap: 6,
    align: "center",
    radius: 6,
    hover: "surface-hover",
    press: "surface-press",
    hoverTransition: "instant",
    helpSide: "right",
    shrink: false,
});
const SELECTED = Object.freeze({ fill: "surface-press", hover: "surface-press" });
const SLOT = Object.freeze({ w: 16, h: 16, center: true, shrink: false });
const TITLE = Object.freeze({ size: 13, weight: "regular", lineHeight: 18, noWrap: true, truncate: true, grow: 1, shrink: true, minW: 0 });
const NAME = Object.freeze({ size: 13, weight: "medium", lineHeight: 18, noWrap: true, truncate: true, shrink: true, minW: 0 });
const META = Object.freeze({ size: 11, weight: "regular", lineHeight: 16, tabular: true, noWrap: true, shrink: false });
const PROJECT = Object.freeze({ size: 11, weight: "regular", lineHeight: 16, noWrap: true, truncate: true, shrink: true, minW: 0, maxW: 90, color: "text-faint" });
const NOTE_TEXT = Object.freeze({ size: 12, lineHeight: 16, color: "text-faint", wrap: true, maxLines: 2 });
const MESSAGE_TEXT = Object.freeze({ size: 12, lineHeight: 16, color: "text-muted", wrap: true, maxLines: 3 });
const COUNT = Object.freeze({ minW: 18, h: 18, px: 5, radius: 9, center: true, shrink: false });
/** A question mark or spinner in a count's place, in a box as tall as the count. */
const COUNT_SLOT = Object.freeze({ w: COUNT.h, h: COUNT.h, center: true, shrink: false });
const COUNT_TEXT = Object.freeze({ size: 11, lineHeight: 18, tabular: true, noWrap: true });
const HANDLE = Object.freeze({ w: 16, h: 20, shrink: false, cursor: "grab" });
const HANDLE_BOX = Object.freeze({ w: 16, h: 20, center: true });
/** The rule over the section's height, with the line at its top: the section's gap under it makes up the rest. */
const TOP_RULE = 11;
const DOT = Object.freeze({ w: 7, h: 7, radius: 3.5 });
const IDLE = Object.freeze({ w: 6, h: 6, radius: 3, fill: "text-faint", opacity: 0.35 });
/** A dot's pulse while background work runs on after the agent is done: down to almost gone and back. */
const PULSE_PERIOD = 1.73;
const PULSE = `blink:${PULSE_PERIOD}:0.08`;
/** How long the app's spinner takes to turn once: about 0.9 seconds, measured in the app. */
const SPIN_PERIOD = 0.9;
/** The rank in the Unread group of an unread session. */
const UNREAD_RANK = 3;
/**
 * The rank in the Unread group of a session you read and left: below the unread ones, whatever it was when you opened
 * it (the user's choice, 2026-12-23).
 */
const LEAVING_RANK = 4;
/**
 * The wheel of a session leaving the Unread group, in the spinner's colours and as big as it draws: a ring 12 across
 * with a 2-point stroke covers what a 14-point spinner does.
 */
const WHEEL = Object.freeze({ size: 12, strokeWidth: 2, track: /** @type {Color} */ ("border-base"), progress: /** @type {Color} */ ("icon-weak") });
/** The wheel's box: as big as the menu button, so its round hover fill shows around the ring. */
const WHEEL_BOX = Object.freeze({ w: 20, h: 20, radius: 10, center: true, shrink: false, hover: /** @type {Color} */ ("surface-press") });
/** @param {UiIconButtonProps} props */
const tool = (props) => ui.iconButton(Object.assign({ size: "small", variant: "ghost", shrink: false }, props));

/** A short age, as the sidebar shows it: now, 5m, 3h, 2d, then a date. @param {number} time @param {number} now @param {string} locale */
function age(time, now, locale) {
    const elapsed = Math.max(0, now - time);
    if (elapsed < MINUTE) return "now";
    if (elapsed < 60 * MINUTE) return `${Math.floor(elapsed / MINUTE)}m`;
    if (elapsed < DAY) return `${Math.floor(elapsed / (60 * MINUTE))}h`;
    if (elapsed < WEEK) return `${Math.floor(elapsed / DAY)}d`;
    const date = new Date(time);
    const sameYear = date.getFullYear() === new Date(now).getFullYear();
    return date.toLocaleDateString(locale, sameYear ? { month: "short", day: "numeric" } : { year: "numeric", month: "short" });
}

/** Time left, in minutes and seconds such as 4m 05s, or only seconds under a minute. @param {number} ms */
function timeLeft(ms) {
    const seconds = Math.max(0, Math.ceil(ms / 1000));
    const rest = seconds % 60;
    return seconds < 60 ? `${rest}s` : `${Math.floor(seconds / 60)}m ${String(rest).padStart(2, "0")}s`;
}

/**
 * An age's look: bold in the text colour for 5 minutes, then plain until 15, in muted text for the rest of the day, and
 * faded once it's a date. A session's title takes its age's colour, but not its weight.
 * @param {number} time @param {number} now
 * @returns {UiTextProps}
 */
function recency(time, now) {
    const elapsed = Math.max(0, now - time);
    if (elapsed < 5 * MINUTE) return { color: "text-chrome", weight: "semibold" };
    if (elapsed < 15 * MINUTE) return { color: "text-chrome" };
    if (elapsed < DAY) return { color: "text-muted" };
    if (elapsed >= WEEK) return { color: "text-weaker" };
    return { color: "text-faint" };
}

/** The nodes that are there. @param {(UiNode | null | undefined | false)[]} nodes @returns {UiNode[]} */
const compact = (nodes) => /** @type {UiNode[]} */ (nodes.filter(Boolean));

/**
 * A running text's sweep. Its band crosses `travel` points from just before the text in `period` seconds, easing in and
 * out, in two layers: soft edges in the colour of an age from a day to a week around a core in that of a date.
 */
const SWEEP = Object.freeze({ travel: 528, period: 1.73, edge: 28, core: 40 });

/**
 * A running row's text: in its usual colour, with a lighter band sweeping across it, the other way round from the
 * app's shimmer, which only brightens dimmed text. Each layer of the band is a box that slides across and clips a
 * lighter copy of the text, which slides back as far, so its letters stay over the text's. A `slide` loop moves a box
 * by multiples of its own width, so the copy sits in a box as wide as the band travels. The text doesn't truncate, as
 * the copies can't know where an ellipsis would go: a box in its place clips it. With a `beat`, the band's layers are
 * keyed by it, so a new beat starts them again.
 * @param {string} content @param {UiTextProps} props @param {Color} color @param {boolean} still @param {number} [beat]
 */
function shimmer(content, props, color, still, beat) {
    const { grow, shrink, minW, maxW, opacity } = props;
    const height = props.lineHeight || 18;
    /** @type {UiTextProps} */
    const text = Object.assign({}, props, { truncate: false });
    for (const key of /** @type {const} */ (["grow", "shrink", "minW", "maxW", "opacity"])) delete text[key];
    const { travel, period } = SWEEP;
    /** @param {number} left @param {number} width @param {Color} tone */
    const layer = (left, width, tone) =>
        ui.box(beat === undefined ? {} : { key: `${tone}:${beat}` }, { pin: { left, top: 0 }, w: width, h: height, clip: true, loop: `slide:${period}:${travel / width}:0` }, [
            ui.box({ pin: { left: -left, top: 0 }, w: travel, h: height, loop: `slide:${period}:-1:0` }, [ui.text(content, text, { color: tone })]),
        ]);
    const width = SWEEP.core + 2 * SWEEP.edge;
    /** @type {UiBoxProps} */
    const box = { h: height, clip: true };
    if (grow !== undefined) box.grow = grow;
    if (shrink !== undefined) box.shrink = shrink;
    if (minW !== undefined) box.minW = minW;
    if (maxW !== undefined) box.maxW = maxW;
    if (opacity !== undefined) box.opacity = opacity;
    return ui.box(
        box,
        compact([
            ui.text(content, text, { color }),
            !still && layer(-width, width, "text-faint"),
            !still && layer(SWEEP.edge - width, SWEEP.core, "text-weaker"),
        ]),
    );
}

/**
 * @typedef {import("./actions").ServerActions} ServerActions
 * @typedef {import("./groups").SessionEntry} SessionEntry
 * @typedef {import("./groups").GroupNode} GroupNode
 * @typedef {{ title: string, icon?: IconName, detail?: string, danger?: boolean, enabled?: boolean, checked?: boolean, children?: MenuLine[], run?: () => void }} MenuItem
 * @typedef {MenuItem | "separator"} MenuLine
 * @typedef {"spin" | "sweep" | "pulse"} Beat
 */

/**
 * One row of the list. `height` is what the row takes, for the list's own height, and `top` the space above it.
 * @typedef {{ key: string, height: number, top?: number, kind: string, [field: string]: any }} Row
 */

/**
 * @param {WindowContext} ctx
 * @param {{ world: import("./state").World, actions: import("./actions").Actions, changed: ScriptSignal<[]> }} deps
 */
function createSidebar(ctx, deps) {
    const { world, actions, changed } = deps;
    const Menu = ctx.GetService("Menu");
    const App = ctx.GetService("App");
    const Layout = ctx.GetService("Layout");
    const notify = () => changed.Fire();
    /**
     * From Desktop 2.7.0 the app's own rows, New session, Home and the rest, sit above the section, so a rule sets it
     * apart from them too (the user asked, 2026-12-30). See .decisions/sidebar-position.md.
     */
    const ruleOnTop = versionAtLeast(App.Version, "2.7.0");

    // ---- What the list shows, besides the data ---------------------------------------------------------------------

    const search = ctx.CreateEditor("");
    let query = "";
    /** @type {TaskHandle | undefined} */
    let searchTask;
    let searchRun = 0;

    /** Redraws rows without building the list again: hovering, a menu opening. */
    const hover = /** @type {ScriptSignal<[]>} */ (ctx.CreateSignal());
    /** @type {string | undefined} */
    let hovered;
    /** The row whose menu is open: it stays as hovered until the menu closes. @type {string | undefined} */
    let menuFor;
    /** The row whose session is being dragged: it stays as hovered, so its handle stays under the drag. @type {string | undefined} */
    let draggedRow;
    /** @param {string} key */
    const isHot = (key) => key === hovered || key === menuFor || key === draggedRow;

    /** The list's height while the user drags the line under it; undefined otherwise. @type {number | undefined} */
    let dragging;
    let dragStart = 0;
    let gripHovered = false;
    /**
     * The list's height: where the line under it sits. It starts at the height the user left it at, and only rows
     * that outgrow it push it down. Undefined until the first render.
     * @type {number | undefined}
     */
    let lineAt;
    /** What the line was last placed for: the rows' height, whether they were loading, and the saved height. */
    let placed = { total: 0, loading: true, rest: 0 };

    /** A session's row to scroll into view once it shows: the current session's, or the one Jump to group goes to. @type {string | undefined} */
    let reveal;
    /**
     * The session you're reading stays in the Unread group, at the place it had there, until you open another: its
     * key and its rank in the group. So reading it doesn't take its row from under the pointer.
     * @type {{ key: string, rank: number } | undefined}
     */
    let kept;
    /**
     * The session a press in the list opens, until the app says it's open. The press moves the Unread group at once,
     * so the list animates it: see `.decisions/rows-move-inside-a-press.md`. @type {string | undefined}
     */
    let opening;
    /** The Unread groups' sessions as they were last built, with their ranks, by session key. @type {Map<string, number>} */
    let lastUnread = new Map();
    /**
     * Sessions you read there and left stay in the Unread group for the Unread grace period, below its other sessions,
     * while nothing goes on in them: when you left them, by session key. Opening one again starts its time over once
     * you leave it again.
     * @type {Map<string, number>}
     */
    const leaving = new Map();
    /** The Unread grace period, in milliseconds: 0 when sessions leave the Unread group as you leave them. */
    const grace = () => actions.unreadGrace() * MINUTE;
    /** Fires each second while sessions are leaving the Unread group, to drain their wheels. */
    const countdown = /** @type {ScriptSignal<[]>} */ (ctx.CreateSignal());
    /** @type {TaskHandle | undefined} */
    let countdownTask;
    /** The list has been drawn once: a view that shows after that fades in. */
    let drawn = false;

    /** Reduced motion is on: running texts don't sweep. */
    let still = false;

    /**
     * With Sync animations on, the beats spinners, sweeps and pulses start again on, a clock for each. The app starts a
     * loop as its node first shows, so rows that started running at different times would turn, sweep or pulse out of
     * step. On each beat of its clock, a kind's nodes take new keys and all start again together. Those already in step
     * are at the end of a loop by then, so only a node that showed since jumps, into step. Turning it on starts the
     * clocks over and builds the list again, which brings them all into step at once.
     */
    const beats = { spin: 0, sweep: 0, pulse: 0 };
    /** @type {[Beat, number][]} */
    const PERIODS = [
        ["spin", SPIN_PERIOD],
        ["sweep", SWEEP.period],
        ["pulse", PULSE_PERIOD],
    ];
    /** Animations are in sync, as the clocks were last started for. */
    let synced = false;
    let epoch = Date.now();
    /** Each clock's next beat. @type {Map<Beat, TaskHandle>} */
    const clocks = new Map();
    /** Fires on a beat that a row has something on. */
    const beat = /** @type {ScriptSignal<[]>} */ (ctx.CreateSignal());
    /** The beats each row built has something on, by row key, so the list builds it again on them. @type {Map<string, Beat[]>} */
    const beating = new Map();
    /** The beats the row being built has something on. @type {Set<Beat>} */
    const building = new Set();
    /** @param {Beat} kind @param {number} period */
    function onClock(kind, period) {
        beats[kind] = Math.round((Date.now() - epoch) / (period * 1000));
        if ([...beating.values()].some((kinds) => kinds.includes(kind))) beat.Fire();
        clocks.set(kind, task.delay((epoch + (beats[kind] + 1) * period * 1000 - Date.now()) / 1000, () => onClock(kind, period)));
    }
    /** Starts the clocks over as Sync animations turns on, or stops them as it turns off. */
    function syncAnimations() {
        const on = actions.syncAnimations();
        if (on === synced) return;
        synced = on;
        for (const handle of clocks.values()) task.cancel(handle);
        clocks.clear();
        epoch = Date.now();
        for (const [kind, period] of PERIODS) {
            beats[kind] = 0;
            if (on) clocks.set(kind, task.delay(period, () => onClock(kind, period)));
        }
    }
    /** The beat a node of `kind` goes by, which its key takes; undefined while animations aren't in sync. @param {Beat} kind */
    const onBeat = (kind) => {
        if (!synced) return undefined;
        building.add(kind);
        return beats[kind];
    };
    /** Keys a node by its beat of `kind`, while animations are in sync. @param {Beat} kind @returns {{ key?: string }} */
    const beatKey = (kind) => {
        const at = onBeat(kind);
        return at === undefined ? {} : { key: `${kind}:${at}` };
    };
    /** A running text's sweep, on the sweep's beat. @param {string} content @param {UiTextProps} props @param {Color} color */
    const sweep = (content, props, color) => shimmer(content, props, color, still, still ? undefined : onBeat("sweep"));

    let now = Date.now();
    const tick = () => {
        now = Date.now();
        notify();
        task.delay(60, tick);
    };
    task.delay(60, tick);

    search.Changed.Connect((text) => setQuery(text));
    search.KeyPressed.Connect((key) => {
        if (key === "Escape" && query) search.SetText("");
    });

    /** @param {string} text */
    function setQuery(text) {
        if (text === query) return;
        query = text;
        notify();
        if (searchTask) task.cancel(searchTask);
        searchTask = undefined;
        const term = text.trim();
        if (!term) return;
        const run = ++searchRun;
        // Subagents aren't in the index, so a search also asks the servers for matching ones.
        searchTask = task.delay(SEARCH_DELAY, () => {
            for (const server of actions.list()) void server.data.subagents.search(term, () => run !== searchRun);
        });
    }

    /**
     * Moves the Unread group on to the session with this key as it opens. The session kept there while you read it
     * stays a while once you leave it. Opening one that's leaving keeps it again, and its time starts over when you
     * leave it again. Opening a session that was in the group keeps it there. It may already be read by now, so this
     * looks at the group as it was last built.
     * @param {string | undefined} key
     */
    function arrive(key) {
        if (kept && kept.key !== key && grace() > 0) leaving.set(kept.key, Date.now());
        if (key !== undefined) leaving.delete(key);
        startCountdown();
        const rank = key === undefined ? undefined : lastUnread.get(key);
        kept = key !== undefined && rank !== undefined ? { key, rank } : undefined;
    }

    world.CurrentChanged.Connect(() => {
        const current = world.current();
        opening = undefined;
        reveal = current ? sessionKey(current.server, current.id) : undefined;
        arrive(reveal);
        if (!current) return;
        // The current session is a subagent: find the subagents above it, to show it under its root session.
        const server = actions.forServer(current.server);
        if (server)
            void server.data.index.ensure().then(() => {
                if (!server.data.index.get(current.id)) return server.data.subagents.trace(current.id);
            });
    });
    {
        const current = world.current();
        if (current) reveal = sessionKey(current.server, current.id);
    }

    /** @param {string} server @param {string} id */
    function sessionKey(server, id) {
        return `s\n${server}\n${id}`;
    }

    /** Counts down each second while sessions are leaving the Unread group. */
    function startCountdown() {
        if (countdownTask === undefined && leaving.size > 0) countdownTask = task.delay(1, countDown);
    }

    /** Drains the wheels of the sessions leaving the Unread group, and takes out the ones whose time is up. */
    function countDown() {
        countdownTask = undefined;
        const at = Date.now() - grace();
        let gone = false;
        for (const [key, left] of Array.from(leaving))
            if (left <= at) {
                leaving.delete(key);
                gone = true;
            }
        if (gone) notify();
        else countdown.Fire();
        startCountdown();
    }

    /** Takes a session you left out of the Unread group before its time is up. @param {string} key */
    function letGo(key) {
        if (leaving.delete(key)) notify();
    }

    /** @param {string} key @param {boolean} entered */
    function setHovered(key, entered) {
        const next = entered ? key : hovered === key ? undefined : hovered;
        if (next === hovered) return;
        hovered = next;
        hover.Fire();
    }

    /** @param {string | undefined} key */
    function setDragged(key) {
        if (key === draggedRow) return;
        draggedRow = key;
        hover.Fire();
    }

    /**
     * While a group is dragged by its handle, the rows a drop does nothing on: groups in another list, and groups pinned
     * when it isn't, or not pinned when it is. Ungrouped takes only a top-level group that isn't pinned. They take no
     * drop, so the app draws no line for it there (the user asked, 2026-12-29). `path` is undefined for Ungrouped.
     * @param {ServerActions} server @param {string | undefined} path
     */
    function refuses(server, path) {
        const prefix = `g\n${server.key}\n`;
        if (!draggedRow || !draggedRow.startsWith(prefix)) return false;
        const dragged = draggedRow.slice(prefix.length);
        const pinned = server.isPinned(dragged);
        if (path === undefined) return groups.parentOf(dragged) !== undefined || pinned;
        return groups.parentOf(path) !== groups.parentOf(dragged) || server.isPinned(path) !== pinned;
    }

    /**
     * Opens a row's menu beside its ⋯ button, or where the user right-clicked.
     * @param {string} key
     * @param {string} label
     * @param {MenuLine[]} lines
     * @param {{ anchorKey?: string, x?: number, y?: number }} where
     */
    async function openMenu(key, label, lines, where) {
        /** @type {Map<string, () => void>} */
        const runs = new Map();
        /** An item's entry, and its submenu's, under ids that start with `id`. @param {MenuItem} line @param {string} id @returns {MenuEntry} */
        const entry = (line, id) => {
            if (line.run) runs.set(id, line.run);
            /** @type {MenuEntry} */
            const item = { id, title: line.title, icon: line.icon, danger: line.danger };
            if (line.detail) item.detail = line.detail;
            if (line.enabled === false) item.enabled = false;
            if (line.checked) item.checked = true;
            if (line.children) item.children = line.children.map((child, at) => (child === "separator" ? { kind: /** @type {const} */ ("separator") } : entry(child, `${id}.${at}`)));
            return item;
        };
        /** @type {MenuEntry[]} */
        const items = lines.map((line, at) => (line === "separator" ? { kind: /** @type {const} */ ("separator") } : entry(line, String(at))));
        menuFor = key;
        hover.Fire();
        try {
            /** @type {MenuOpenSpec} */
            const spec = Object.assign({ items, label, side: /** @type {Side} */ ("bottom"), align: /** @type {Align} */ ("end") }, where);
            const picked = await Menu.OpenAsync(spec);
            const run = picked ? runs.get(picked) : undefined;
            if (run) run();
        } finally {
            if (menuFor === key) {
                menuFor = undefined;
                hover.Fire();
            }
        }
    }

    // ---- Building the rows -----------------------------------------------------------------------------------------

    /**
     * One server's groups and sessions, for one build of the list.
     * @param {ServerActions} server
     * @param {string} needle
     * @param {boolean} archiveView The Archive view: archived groups and sessions only, in their group tree.
     */
    function serverView(server, needle, archiveView) {
        const { index, subagents } = server.data;
        const searching = needle.length > 0;
        const current = world.current();
        const here = current && current.server === server.key ? current.id : undefined;
        /** The Archive view keeps its own fold of groups and servers, apart from the active list. @param {string} key */
        const viewKey = (key) => (archiveView ? `${ARCHIVE_KEY}\n${key}` : key);

        /**
         * The subagents from a root session down to the given one, top first, with that root session. Undefined for a
         * root session, and while part of the line is unknown.
         * @param {string} id
         */
        function lineOf(id) {
            /** @type {string[]} */
            const line = [];
            for (let entry = subagents.get(id); entry && line.length < MAX_DEPTH; entry = subagents.get(entry.parentID)) {
                line.unshift(entry.id);
                if (index.get(entry.parentID)) return { root: entry.parentID, line };
            }
            return undefined;
        }

        /** Subagents whose titles match the search, with the subagents above them, by their root session. @type {Map<string, string[]>} */
        const matches = new Map();
        if (searching)
            for (const entry of subagents.entries()) {
                if (!entry.title.toLowerCase().includes(needle)) continue;
                const found = lineOf(entry.id);
                if (found) matches.set(found.root, (matches.get(found.root) || []).concat(found.line));
            }

        /** Subagents that show under a collapsed session: the line down to the current session, and to search matches. */
        const pinned = new Set(Array.from(matches.values()).flat());
        const line = here ? lineOf(here) : undefined;
        if (line) line.line.forEach((id) => pinned.add(id));

        /**
         * Waiting for an answer and unread first, then running or with background work running, then the rest, each as
         * its row shows it.
         * @param {SessionEntry} entry
         */
        const rank = (entry) =>
            server.asking(entry.id) ? 0 : server.working(entry.id) ? 1 : server.unread(entry) ? 0 : server.background(entry.id) ? 1 : 2;

        /** @param {string} path */
        const groupMatches = (path) =>
            path
                .toLowerCase()
                .split("/")
                .some((name) => name.includes(needle));

        /** Whether a root session matches the search: its title, folder, group, or a matching subagent. @param {SessionEntry} entry */
        const matchesQuery = (entry) =>
            entry.title.toLowerCase().includes(needle) ||
            groups.basename(entry.directory).toLowerCase().includes(needle) ||
            (entry.group !== undefined && groupMatches(entry.group)) ||
            matches.has(entry.id);

        // While searching in the active list, results include archived sessions and groups, so search finds everything.
        // The Archive view searches the archive alone. Without a search, each view shows only its own sessions.
        const sessions = index.entries().filter((entry) => {
            if (searching) return archiveView ? !!entry.archived && matchesQuery(entry) : matchesQuery(entry);
            return archiveView ? !!entry.archived : !entry.archived;
        });
        // An archived group still shows while it holds a session that isn't archived, such as one restored in the app.
        const known = server.knownGroups();
        // The Archive view keeps the tree: archived groups with their ancestors, and the groups archived sessions sit in
        // (buildTree adds their paths and ancestors). An active group with nothing archived doesn't show there.
        const paths = archiveView
            ? Array.from(groups.withAncestors(known.filter((path) => server.isGroupArchived(path))))
            : searching
              ? known
              : known.filter((path) => !server.isGroupArchived(path));
        // Each list of groups is in the order Sort groups by picked, with the pinned ones first. By activity, only the
        // sessions this view shows count, and a group where something runs, waits for an answer or has background work
        // running counts as the most recent (the user's choices, 2026-12-28). A manual order is the one the user
        // dragged the groups into.
        const sort = actions.groupSort();
        const manual = groups.isManual(sort);
        if (manual) server.arrangeNew(known);
        /** @param {SessionEntry} entry */
        const active = (entry) => server.working(entry.id) || server.asking(entry.id) || server.background(entry.id);
        const order = { rank, sort, active, pinned: server.isPinned, arranged: server.arranged() };
        const tree = groups.buildTree(
            paths,
            sessions,
            searching ? Object.assign({ prune: true, keep: (/** @type {string} */ path) => groupMatches(groups.nameOf(path)) }, order) : order,
        );

        /** @param {string} key */
        const expanded = (key) => searching || !server.isCollapsed(viewKey(key));
        const archivedCount = index.entries().filter((entry) => !!entry.archived).length;

        /** Unread as its row shows it: a working session shows its spinner instead, and one waiting for an answer counts. @param {SessionEntry} entry */
        const shownUnread = (entry) => server.asking(entry.id) || (server.unread(entry) && !server.working(entry.id));
        /** @param {GroupNode} node @returns {boolean} */
        const anyUnread = (node) => node.sessions.some(shownUnread) || node.groups.some(anyUnread);
        /** @param {GroupNode} node */
        const ownWorking = (node) => node.sessions.some((entry) => server.working(entry.id));
        /** @param {GroupNode} node @returns {boolean} */
        const anyWorking = (node) => ownWorking(node) || node.groups.some(anyWorking);
        /** @param {GroupNode} node */
        const ownAsking = (node) => node.sessions.some((entry) => server.asking(entry.id));
        /** @param {GroupNode} node @returns {boolean} */
        const anyAsking = (node) => ownAsking(node) || node.groups.some(anyAsking);
        /** @param {GroupNode} node */
        const ownBackground = (node) => node.sessions.some((entry) => server.background(entry.id));
        /** @param {GroupNode} node @returns {boolean} */
        const anyBackground = (node) => ownBackground(node) || node.groups.some(anyBackground);

        const empty = tree.roots.length === 0 && tree.ungrouped.length === 0;

        /** Runs, has background work running, is unread or waits for an answer: what the Unread group holds. @param {SessionEntry} entry */
        const pending = (entry) => server.asking(entry.id) || server.working(entry.id) || server.background(entry.id) || server.unread(entry);
        /**
         * The Unread group lists waiting for an answer first, then running, then with background work running, then
         * unread, then the ones you read and left (`LEAVING_RANK`).
         * @param {SessionEntry} entry
         */
        const unreadRank = (entry) =>
            server.asking(entry.id) ? 0 : server.working(entry.id) ? 1 : server.background(entry.id) ? 2 : UNREAD_RANK;
        /**
         * The Unread group's sessions, each kind newest first, with the session kept there while you read it, and the
         * ones you read and left, until their time is up. Only in the active list, and not while searching: the
         * results show every match in its group.
         * @type {{ entry: SessionEntry, rank: number, until?: number }[]}
         */
        const unreadList = [];
        const clock = Date.now();
        const period = grace();
        if (actions.showUnread() && !archiveView && !searching)
            for (const entry of index.entries()) {
                if (entry.archived) continue;
                const key = sessionKey(server.key, entry.id);
                const held = kept && kept.key === key ? kept.rank : undefined;
                const left = held === undefined ? leaving.get(key) : undefined;
                const going = left !== undefined && left + period > clock;
                if (pending(entry)) unreadList.push({ entry, rank: unreadRank(entry) });
                else if (held !== undefined) unreadList.push({ entry, rank: held });
                else if (going) unreadList.push({ entry, rank: LEAVING_RANK, until: left + period });
            }
        unreadList.sort((a, b) => a.rank - b.rank || b.entry.updated - a.entry.updated);

        /** Everything the server's section holds, summed up as a collapsed group's row shows it. */
        const summary = () => ({
            count: tree.roots.reduce((sum, node) => sum + node.count, 0) + tree.ungrouped.length,
            unread: tree.roots.some(anyUnread) || tree.ungrouped.some(shownUnread),
            working: tree.roots.some(anyWorking) || tree.ungrouped.some((entry) => server.working(entry.id)),
            asking: tree.roots.some(anyAsking) || tree.ungrouped.some((entry) => server.asking(entry.id)),
            background: tree.roots.some(anyBackground) || tree.ungrouped.some((entry) => server.background(entry.id)),
        });

        /**
         * What lists under a session: while it's expanded, its background jobs, then its subagents, each newest first.
         * Collapsed, only the subagents on the way to the current one or to a search match. Under a session's copy in
         * the Unread group, `inUnread`, it follows that copy's own expanding, lists only the subagents still going on,
         * and shows nothing while it's collapsed.
         * @param {Row[]} rows @param {string} parent @param {number} depth @param {boolean} [inUnread]
         */
        function pushSubagents(rows, parent, depth, inUnread) {
            const open = subagents.isExpanded(parent, inUnread);
            const prefix = inUnread ? "r\n" : "";
            if (open)
                for (const job of server.jobsOf(parent))
                    rows.push({ key: `${prefix}j\n${sessionKey(server.key, job.id)}`, height: ROW, kind: "job", server, job, depth });
            const all = subagents.childrenOf(parent);
            const shown = inUnread ? (open ? activeSubagents(server, parent) : []) : open ? all : all.filter((entry) => pinned.has(entry.id));
            for (const entry of shown) {
                rows.push({ key: `${prefix}${sessionKey(server.key, entry.id)}`, height: ROW, kind: "subagent", server, entry, depth, here, inUnread });
                pushSubagents(rows, entry.id, depth + 1, inUnread);
            }
        }

        /** @param {Row[]} rows @param {SessionEntry} entry @param {number} depth */
        function pushSession(rows, entry, depth) {
            rows.push({ key: sessionKey(server.key, entry.id), height: ROW, kind: "session", server, entry, depth, here, searching, archiveView });
            pushSubagents(rows, entry.id, depth + 1);
        }

        /**
         * A group's row, then its subgroups and sessions while it's open. In a manual order, its handle drags it within
         * its list, of `siblings` groups, only in the whole active list: search and the Archive view show part of it.
         * @param {Row[]} rows @param {GroupNode} node @param {number} depth @param {number} siblings
         */
        function pushGroup(rows, node, depth, siblings) {
            const open = expanded(node.path);
            // A collapsed group shows what runs or waits anywhere inside it. Open, its rows show their own.
            rows.push({
                key: `g\n${server.key}\n${node.path}`,
                height: ROW,
                kind: "group",
                server,
                node,
                depth,
                open,
                archiveView,
                reorder: manual && !searching && !archiveView && siblings > 1,
                collapseKey: viewKey(node.path),
                count: node.count,
                working: !open && anyWorking(node),
                asking: !open && anyAsking(node),
                background: !open && anyBackground(node),
                // A collapsed group hides its rows, so its count shows when anything inside is unread.
                unread: !open && anyUnread(node),
            });
            if (!open) return;
            for (const child of node.groups) pushGroup(rows, child, depth + 1, node.groups.length);
            for (const entry of node.sessions) pushSession(rows, entry, depth + 1);
        }

        /** @param {Row[]} rows */
        function pushUngrouped(rows) {
            const list = tree.ungrouped;
            const open = expanded(UNGROUPED);
            rows.push({
                key: `u\n${server.key}`,
                height: ROW,
                kind: "ungrouped",
                server,
                count: list.length,
                open,
                archiveView,
                collapseKey: viewKey(UNGROUPED),
                working: !open && list.some((entry) => server.working(entry.id)),
                asking: !open && list.some((entry) => server.asking(entry.id)),
                background: !open && list.some((entry) => server.background(entry.id)),
                unread: !open && list.some(shownUnread),
            });
            if (open) for (const entry of list) pushSession(rows, entry, 1);
        }

        /**
         * The Unread group, on top of the server's groups while it holds something. Its sessions show in their own
         * groups too. Each copy here expands on its own, and shows no subagents while it's collapsed. Its count always
         * shows: nothing sweeps or spins in its place.
         * @param {Row[]} rows
         */
        function pushUnread(rows) {
            if (unreadList.length === 0) return;
            const open = !server.isCollapsed(UNREAD);
            rows.push({
                key: `r\n${server.key}`,
                height: ROW,
                kind: "unread",
                server,
                count: unreadList.length,
                open,
                collapseKey: UNREAD,
                unread: !open && unreadList.some(({ entry }) => shownUnread(entry)),
            });
            if (!open) return;
            for (const { entry, rank, until } of unreadList) {
                // A session you leave goes to the bottom under a key of its own, so the list takes out the row that
                // goes and brings in the one that comes (the user's choice, 2026-12-28).
                const key = `r\n${sessionKey(server.key, entry.id)}${rank === LEAVING_RANK ? "\nleft" : ""}`;
                rows.push({ key, height: ROW, kind: "session", server, entry, depth: 1, here, inUnread: true, until });
                pushSubagents(rows, entry.id, 2, true);
            }
        }

        /** @param {Row[]} rows */
        function pushStatus(rows) {
            if (index.status() === "error")
                rows.push({ key: `e\n${server.key}`, height: ROW, kind: "error", server, message: index.error() || "" });
            else rows.push({ key: `l\n${server.key}`, height: ROW, kind: "loading" });
        }

        /** The server's groups and sessions, as the list shows them while it shows one server. @param {Row[]} rows */
        function pushBody(rows) {
            if (index.status() !== "ready") return pushStatus(rows);
            pushUnread(rows);
            if (!archiveView && server.data.settings.missing() && !searching)
                rows.push({
                    key: `p\n${server.key}`,
                    height: NOTE,
                    kind: "note",
                    text: "The plugin isn’t installed on this server, so its groups have no default folder or context.",
                });
            for (const node of tree.roots) pushGroup(rows, node, 0, tree.roots.length);
            if (!archiveView && !searching && tree.roots.length === 0)
                rows.push({
                    key: `m\n${server.key}`,
                    height: MESSAGE,
                    kind: "message",
                    text: "No groups yet. Make one with the folder button above, then drag sessions onto it or pick Move to group… in a session’s menu.",
                });
            if (tree.ungrouped.length > 0 || (!archiveView && !searching)) pushUngrouped(rows);
        }

        /** The server's name, with its groups and sessions under it while it's open. @param {Row[]} rows @param {boolean} first */
        function pushSection(rows, first) {
            if (searching && empty) return;
            // The Archive view lists only servers that hold something archived.
            if (archiveView && !searching && empty && index.status() === "ready") return;
            if (!first) rows.push({ key: `-\n${server.key}`, height: SEPARATOR, kind: "separator" });
            const collapseKey = viewKey(server.key);
            const open = searching || !actions.isServerCollapsed(collapseKey);
            const sum = summary();
            rows.push({
                key: `srv\n${server.key}`,
                height: ROW,
                kind: "server",
                server,
                open,
                archiveView,
                collapseKey,
                count: sum.count,
                working: !open && sum.working,
                asking: !open && sum.asking,
                background: !open && sum.background,
                unread: !open && sum.unread,
            });
            if (!open) return;
            if (index.status() !== "ready") {
                if (server.data.connected()) return pushStatus(rows);
                rows.push({ key: `n\n${server.key}`, height: NOTE, kind: "note", text: "Not connected. Its sessions show once the app connects to it." });
                return;
            }
            pushUnread(rows);
            if (!archiveView && server.data.settings.missing() && !searching)
                rows.push({
                    key: `p\n${server.key}`,
                    height: NOTE,
                    kind: "note",
                    text: "The plugin isn’t installed on this server, so its groups have no default folder or context.",
                });
            for (const node of tree.roots) pushGroup(rows, node, 0, tree.roots.length);
            if (tree.ungrouped.length > 0 || (!archiveView && !searching)) pushUngrouped(rows);
        }

        return { server, empty, here, ready: index.status() === "ready", archivedCount, unread: unreadList, pushBody, pushSection };
    }

    /**
     * The list's rows, and in the Archive view how many sessions are archived, for its heading.
     * @type {{ version: string, rows: Row[], archived?: number }}
     */
    let built = { version: "", rows: [] };

    /** The list's rows, built again only when the data, the prefs, the search or the clock changed. */
    function rows() {
        const version = `${changed.Version()}`;
        if (built.version === version) return built.rows;
        // The list builds every row it shows again, which say again what they have on a beat.
        beating.clear();
        const needle = query.trim().toLowerCase();
        const archiveView = actions.showArchived();
        const views = actions.list().map((server) => serverView(server, needle, archiveView));
        /** @type {Row[]} */
        const list = [];
        if (views.length === 0) list.push({ key: "loading", height: ROW, kind: "loading" });
        else if (views.length === 1) views[0].pushBody(list);
        else views.forEach((view, at) => view.pushSection(list, at === 0 || list.length === 0));
        if (needle && views.length > 0 && views.every((view) => view.empty))
            list.push({ key: "nothing", height: ROW, kind: "message", text: `Nothing matches “${query.trim()}”.` });
        else if (archiveView && !needle && views.length > 0 && views.every((view) => view.empty && view.ready))
            list.push({ key: "none", height: ROW, kind: "message", text: "No archived sessions or groups." });
        list.forEach((row, at) => {
            row.top = at > 0 ? GAP : 0;
        });
        const archived = archiveView ? views.reduce((sum, view) => sum + view.archivedCount, 0) : undefined;
        lastUnread = new Map();
        for (const view of views) for (const { entry, rank } of view.unread) lastUnread.set(sessionKey(view.server.key, entry.id), rank);
        // The session you're reading keeps its place in the Unread group once it's read, until you open another.
        const current = world.current();
        const reading = opening !== undefined ? opening : current ? sessionKey(current.server, current.id) : undefined;
        const held = reading === undefined ? undefined : lastUnread.get(reading);
        if (reading !== undefined && held !== undefined) kept = { key: reading, rank: held };
        built = { version, rows: list, archived };
        return list;
    }

    // ---- Drawing the rows ------------------------------------------------------------------------------------------

    /** @param {boolean} open */
    const chevron = (open) => ui.icon(open ? "chevron-down" : "chevron-right", { size: 12, color: "icon-weak" });

    /**
     * The mark of a session waiting for your answer: a white question mark on a filled circle `size` across, so it
     * stands out more than the app's outline `help` icon did.
     * @param {number} size
     */
    const askingMark = (size) =>
        ui.box({ w: size, h: size, radius: size / 2, fill: "status-warning", center: true, shrink: false, role: "img", label: "Waiting for your answer" }, [
            ui.text("?", { size: Math.round(size * 0.72), weight: "bold", lineHeight: size, noWrap: true, color: "text-on-accent" }),
        ]);

    /**
     * A dot that pulses, `size` across, while background work runs on after the agent is done. With reduced motion it
     * holds still, darker than an idle dot.
     * @param {{ w: number, h: number }} size @param {UiNode} dot @param {string} label
     */
    const pulse = (size, dot, label) =>
        ui.box({ w: size.w, h: size.h, shrink: false, role: "img", label }, still ? {} : Object.assign({ loop: PULSE }, beatKey("pulse")), [dot]);

    /**
     * Under the folder: a question mark while waiting for an answer, a spinner while working, else a dot, which pulses
     * while background work, such as a shell command, runs on after the agent is done.
     */
    function statusMark(/** @type {{ asking: boolean, working: boolean, background?: boolean, unread?: boolean, failed?: boolean }} */ state) {
        if (state.asking) return askingMark(14);
        if (state.working) return ui.loader(Object.assign({ size: 14, label: "Working" }, beatKey("spin")));
        if (state.unread) {
            const fill = state.failed ? "status-danger" : "accent";
            const label = state.failed ? "Unread, failed" : "Unread";
            if (state.background) return pulse(DOT, ui.box(DOT, { fill }), `${label}, background work still running`);
            return ui.box(DOT, { fill, role: "img", label });
        }
        if (state.background) return pulse(IDLE, ui.box(IDLE, { opacity: 1 }), "Background work still running");
        return ui.box(IDLE);
    }

    /** A group's session count, filled in the unread dot's colour while it hides unread sessions. @param {number} count @param {boolean} unread */
    function countBadge(count, unread) {
        return ui.box(COUNT, { fill: unread ? "accent" : "surface-2" }, [
            ui.text(String(count), COUNT_TEXT, { color: unread ? "text-on-accent" : "text-faint" }),
        ]);
    }

    /** The end of a group's row: its count, or a question mark or spinner in its place; on hover its menu instead, as a session's. */
    function groupEnd(
        /** @type {Row} */ row,
        /** @type {boolean} */ hot,
        /** @type {(() => void) | undefined} */ menu,
        /** @type {string} */ label,
    ) {
        if (hot && menu) return [menuButton(row.key, label, menu)];
        // As big as the count, where it takes the count's place.
        if (row.asking) return [ui.box(COUNT_SLOT, [askingMark(COUNT.h)])];
        if (row.working) return [ui.box(SLOT, [statusMark({ asking: false, working: true })])];
        return [row.count > 0 ? countBadge(row.count, row.unread) : null];
    }

    /** @param {string} key @param {string} label @param {(event?: UiEvent) => void} open */
    function menuButton(key, label, open) {
        return ui.iconButton({
            key: `${key}\nmenu`,
            icon: "outline-dots",
            label,
            size: "small",
            menuTrigger: true,
            shrink: false,
            h: 20,
            w: 20,
            onPress: open,
        });
    }

    /** @param {string} key */
    const menuAt = (key) => ({ anchorKey: `${key}\nmenu` });
    /** @param {UiEvent} event */
    const pointAt = (event) => ({ x: event.x, y: event.y });

    /**
     * The row's frame: its hover and pressed fills, its press and its menu.
     * @param {Row} row
     * @param {UiFrameProps} props
     * @param {UiNode[]} children
     */
    function frame(row, props, children) {
        const key = row.key;
        /** @param {UiEvent} event */
        const onHover = (event) => {
            setHovered(key, !!event.entered);
            if (!event.entered || !row.entry) return;
            const { server, entry } = row;
            // A copy in the Unread group lists only the subagents still going on, so it loads them all to tell which.
            // Under a session that's done, nothing goes on.
            if (!row.inUnread) void server.data.subagents.probe(entry.id);
            else if (goingOn(server, entry.id)) void server.data.subagents.load(entry.id);
        };
        return ui.frame(FRAME, Object.assign({ key: `${key}\nframe`, onHover }, props), children);
    }

    /**
     * A row's own box, with the space above it. The Unread group's rows animate as a session you leave moves to the
     * bottom (the user asked, 2026-12-28): see `.decisions/rows-move-inside-a-press.md`.
     * @param {Row} row @returns {UiBoxProps}
     */
    const slot = (row) =>
        /** @type {UiBoxProps} */ (
            Object.assign(
                { key: row.key, w: "full", h: row.height + (row.top || 0), pt: row.top || 0 },
                row.key.startsWith("r\n") ? { layout: true, matched: row.key.replace(/\nleft$/, ""), exit: "fade" } : {},
                row.key.endsWith("\nleft") ? { enter: "fade slide-down" } : {},
            )
        );

    /** Indents the row by its depth. @param {Row} row @param {UiNode} node */
    const indent = (row, node) => ui.row(slot(row), { pl: (row.depth || 0) * INDENT }, [node]);

    /** @param {Row} row @param {boolean} hot */
    function sessionRow(row, hot) {
        /** @type {ServerActions} */
        const server = row.server;
        /** @type {SessionEntry} */
        const entry = row.entry;
        const id = entry.id;
        const selected = id === row.here;
        const asking = server.asking(id);
        const working = server.working(id) && !asking;
        // Background work, such as a shell command, runs on after the agent is done: its title sweeps, its dot pulses.
        const background = !asking && !working && server.background(id);
        const unread = server.unread(entry);
        const dim = entry.archived && !selected && !row.archiveView ? 0.5 : 1;
        /** Its menu, built as it opens, to see whether Option (Alt) is held. @param {UiEvent} [event] */
        const lines = (event) => sessionMenu(server, entry, row.inUnread === true, !!(event && event.alt));
        const label = "Session actions";
        // A session leaving the Unread group has its title there in the oldest sessions' colour (the user's choice,
        // 2026-12-28).
        const color =
            selected || unread || asking ? "text-chrome" : row.until !== undefined ? "text-weaker" : recency(entry.updated, now).color;
        const title =
            working || background
                ? sweep(entry.title, Object.assign({}, TITLE, { opacity: dim }, background && unread ? { weight: "semibold" } : {}), "text-chrome")
                : ui.text(entry.title, TITLE, unread || asking ? { color, opacity: dim, weight: "semibold" } : { color, opacity: dim });
        const hint = [
            entry.title,
            entry.directory,
            row.inUnread && (entry.group ? `In ${groups.displayPath(entry.group)}` : "Ungrouped"),
            entry.archived && "Archived",
            asking && "Waiting for your answer",
            background && "Background work still running",
        ]
            .filter(Boolean)
            .join("\n");
        const node = frame(
            row,
            Object.assign(
                {
                    label: entry.title,
                    help: hint,
                    onPress: () => {
                        // The press moves the Unread group at once, as folding a group does: the list animates only
                        // what changes inside a press, not once the app says the session is open.
                        if (!selected) {
                            opening = sessionKey(server.key, id);
                            arrive(opening);
                            notify();
                        }
                        server.open(id);
                    },
                    onContextMenu: (/** @type {UiEvent} */ event) => void openMenu(row.key, label, lines(event), pointAt(event)),
                },
                selected ? SELECTED : {},
                // The wheel's 20-point box ends the row 2 points further right, so its centre lines up with the 16-point
                // spinners' on the rows around it.
                row.until !== undefined ? { pr: FRAME.pr - (WHEEL_BOX.w - SLOT.w) / 2 } : {},
            ),
            compact([
                ui.box(SLOT, { opacity: dim }, [
                    hot && expandable(server, id, row.inUnread)
                        ? expandButton(row.key, server, id, row.inUnread)
                        : statusMark({ asking, working, background, unread, failed: entry.failed }),
                ]),
                title,
                row.searching && ui.text(groups.basename(entry.directory), PROJECT, { opacity: dim }),
                // The Unread group holds only copies, so a session is dragged from its group or Ungrouped (the user's
                // choice, 2026-12-23).
                hot && !row.inUnread && dragHandle(row, entry.id, entry.title, "Drag onto a group"),
                hot
                    ? menuButton(row.key, label, (event) => void openMenu(row.key, label, lines(event), menuAt(row.key)))
                    : // A session leaving the Unread group shows only its wheel there, not when it last did something (the
                      // user's choice, 2026-12-28).
                      row.until === undefined &&
                      ui.text(age(entry.updated, now, App.Locale()), META, Object.assign(recency(entry.updated, now), { opacity: dim })),
                // At the row's end, so it stays put as the menu button shows on hover.
                row.until !== undefined && leavingWheel(server, entry, row.until),
            ]),
        );
        // Only groups take drops. The app draws a drop onto a row's top or bottom as a line between rows, which on a
        // session's row looked like a place between sessions (the user's choice, 2026-12-23).
        return indent(row, node);
    }

    /**
     * What a hovered session, or a group in a manual order, is dragged by, beside its ⋯ button. The row itself can't
     * be the drag item: the app starts no drag from a drag item with anything pressable in it, and a drag item passes
     * no click through.
     * @param {Row} row @param {string} data @param {string} label @param {string} help
     */
    function dragHandle(row, data, label, help) {
        return ui.dragItem(
            Object.assign(
                {
                    key: `${row.key}\ndrag`,
                    group: `sg\n${row.server.key}`,
                    data,
                    label,
                    help,
                    onDragStart: () => setDragged(row.key),
                    onDragEnd: () => {
                        if (draggedRow === row.key) setDragged(undefined);
                    },
                },
                HANDLE,
            ),
            [ui.box(HANDLE_BOX, [ui.icon(handleIcon, { size: 16, color: "icon-weak" })])],
        );
    }

    /**
     * The wheel of a session you read and left, in the Unread group: full as you leave it, it drains as its time there
     * runs out. Pressing it takes the session out at once.
     * @param {ServerActions} server @param {SessionEntry} entry @param {number} until
     */
    function leavingWheel(server, entry, until) {
        const key = sessionKey(server.key, entry.id);
        const left = Math.max(0, until - Date.now());
        const when = timeLeft(left);
        return ui.box(
            WHEEL_BOX,
            {
                key: `r\n${key}\nleave`,
                role: "button",
                label: `Leaving Unread in ${when}. Dismiss it now`,
                help: `Leaving Unread in ${when}.\nClick to dismiss it now.`,
                helpSide: "right",
                onPress: () => letGo(key),
            },
            [ui.progressCircle(Object.assign({}, WHEEL, { percentage: Math.min(100, (left * 100) / Math.max(1, grace())) }))],
        );
    }

    /** The session, root or subagent, runs, waits for an answer or has background work running, itself or below it. @param {ServerActions} server @param {string} id */
    const goingOn = (server, id) => server.working(id) || server.asking(id) || server.background(id);

    /** The session's subagents its copy in the Unread group lists: the ones still going on. @param {ServerActions} server @param {string} id */
    const activeSubagents = (server, id) => server.data.subagents.childrenOf(id).filter((entry) => goingOn(server, entry.id));

    /**
     * It has background jobs or subagents to list under it. Under its copy in the Unread group, only subagents still
     * going on count.
     * @param {ServerActions} server @param {string} id @param {boolean} [inUnread]
     */
    const expandable = (server, id, inUnread) =>
        server.jobsOf(id).length > 0 || (inUnread ? activeSubagents(server, id).length > 0 : !!server.data.subagents.has(id));

    /**
     * Shows or hides a session's background jobs and subagents, under its row in its group or, with `inUnread`, in the
     * Unread group.
     * @param {string} key @param {ServerActions} server @param {string} id @param {boolean} [inUnread]
     */
    function expandButton(key, server, id, inUnread) {
        const open = server.data.subagents.isExpanded(id, inUnread);
        const jobs = server.jobsOf(id).length > 0;
        const subs = inUnread ? activeSubagents(server, id).length > 0 : !!server.data.subagents.has(id);
        const what = subs ? (jobs ? "background work and subagents" : "subagents") : "background work";
        return ui.box(
            {
                key: `${key}\nexpand`,
                w: 16,
                h: 16,
                center: true,
                radius: 4,
                hover: "surface-hover",
                role: "button",
                label: `${open ? "Hide" : "Show"} ${what}`,
                onPress: () => server.data.subagents.toggle(id, inUnread),
            },
            [chevron(open)],
        );
    }

    /** A subagent's session: no menu, no dragging, and never unread. @param {Row} row @param {boolean} hot */
    function subagentRow(row, hot) {
        /** @type {ServerActions} */
        const server = row.server;
        const entry = row.entry;
        const id = entry.id;
        const selected = id === row.here;
        const asking = server.asking(id);
        const working = server.working(id) && !asking;
        const background = !asking && !working && server.background(id);
        const title =
            working || background
                ? sweep(entry.title, TITLE, "text-chrome")
                : ui.text(entry.title, TITLE, { color: selected ? "text-chrome" : recency(entry.updated, now).color });
        const hint = [entry.title, entry.directory, asking && "Waiting for your answer", background && "Background work still running"]
            .filter(Boolean)
            .join("\n");
        return indent(
            row,
            frame(
                row,
                Object.assign(
                    {
                        label: entry.title,
                        help: hint,
                        onPress: () => server.open(id),
                    },
                    selected ? SELECTED : {},
                ),
                [
                    ui.box(SLOT, [
                        hot && expandable(server, id, row.inUnread) ? expandButton(row.key, server, id, row.inUnread) : statusMark({ asking, working, background }),
                    ]),
                    title,
                    ui.text(age(entry.updated, now, App.Locale()), META, recency(entry.updated, now)),
                ],
            ),
        );
    }

    /** What each kind of background job's row shows: its icon, and what it does, for the row's hint. */
    const JOB_KINDS = /** @type {Record<string, { icon: IconName, name: string }>} */ ({
        shell: { icon: "terminal", name: "Background command" },
        codemode: { icon: "code-slash", name: "Background script" },
        image: { icon: "photo", name: "Making an image" },
        video: { icon: "outline-video", name: "Making a video" },
    });

    /**
     * A background job under the session that started it: what it runs, sweeping as it runs, and how long it has run.
     * Pressing it opens its session; a shell command's menu stops it.
     * @param {Row} row @param {boolean} hot
     */
    function jobRow(row, hot) {
        /** @type {ServerActions} */
        const server = row.server;
        /** @type {{ id: string, sessionID: string, kind: string, title: string, started: number }} */
        const job = row.job;
        const kind = JOB_KINDS[job.kind] || JOB_KINDS.codemode;
        const text = job.title.trim().split("\n")[0].trim() || kind.name;
        const full = job.title.trim().split("\n").slice(0, 12).join("\n");
        const label = "Command actions";
        /** @type {MenuLine[]} */
        const lines = job.kind === "shell" ? [{ title: "Stop command", icon: "circle-xmark", run: () => void server.stopJob(job.id) }] : [];
        const menu = lines.length > 0 ? () => void openMenu(row.key, label, lines, menuAt(row.key)) : undefined;
        return indent(
            row,
            frame(
                row,
                Object.assign(
                    { label: text, help: full ? `${kind.name}\n${full.slice(0, 600)}` : kind.name, onPress: () => server.open(job.sessionID) },
                    menu ? { onContextMenu: (/** @type {UiEvent} */ event) => void openMenu(row.key, label, lines, pointAt(event)) } : {},
                ),
                compact([
                    ui.box(SLOT, [ui.icon(kind.icon, { size: 14, color: "icon-weak", label: kind.name })]),
                    sweep(text, TITLE, "text-chrome"),
                    hot && menu
                        ? menuButton(row.key, label, menu)
                        : ui.text(age(job.started, now, App.Locale()), META, recency(job.started, now)),
                ]),
            ),
        );
    }

    /**
     * What a drop onto a group's row, or Ungrouped's when `group` is undefined, does: a session moves into it, and a
     * group dragged in a manual order goes above it, below it or in its place, as the drop's placement says.
     * @param {ServerActions} server @param {string | undefined} group
     */
    function dropInto(server, group) {
        return (/** @type {UiEvent} */ event) => {
            // The drop lets go of the dragged row: once the row has moved, its handle may not hear its drag end.
            setDragged(undefined);
            const id = event.data;
            if (id && id.startsWith(GROUP_DRAG)) {
                if (!query.trim() && !actions.showArchived()) server.reorderGroup(id.slice(GROUP_DRAG.length), group, event.placement);
                return;
            }
            const entry = id ? server.data.index.get(id) : undefined;
            if (entry && entry.group !== group) void server.move(entry.id, group);
        };
    }

    /** The plugin's open folder icon. The list's rows find the plugin's own icons only by a name with its id. */
    const folderOpen = `${ctx.id}:folder-open`;
    /** A pinned group's folders, closed and open: the folder with a pin in its corner. */
    const folderPinned = `${ctx.id}:folder-pinned`;
    const folderOpenPinned = `${ctx.id}:folder-open-pinned`;
    const handleIcon = `${ctx.id}:drag-handle`;
    /** Unread grace period's clock: the app has none. Desktop 2.6.7 draws no icon on an item with a submenu, though. */
    const graceIcon = `${ctx.id}:clock`;
    /** Pin group and Unpin group: the app has no pin. */
    const pinIcon = `${ctx.id}:pin`;
    const unpinIcon = `${ctx.id}:pin-slash`;

    /** A group's folder, open while it's expanded; on hover the expand chevron. @param {boolean} open @param {boolean} hot @param {IconName} [icon] */
    const toggle = (open, hot, icon) =>
        hot ? chevron(open) : ui.icon(icon || (open ? folderOpen : "folder"), { size: 16, color: "icon-weak" });

    /** @param {Row} row @param {boolean} hot */
    function groupRow(row, hot) {
        /** @type {ServerActions} */
        const server = row.server;
        /** @type {GroupNode} */
        const node = row.node;
        const path = node.path;
        const archived = server.isGroupArchived(path);
        const dim = archived && !row.archiveView ? 0.5 : 1;
        const lines = groupMenu(server, path, archived, row.archiveView === true);
        const label = "Group actions";
        const menu = lines.length > 0 ? () => void openMenu(row.key, label, lines, menuAt(row.key)) : undefined;
        // Its name sweeps while something inside runs, or has background work running, but nothing waits for an answer.
        const busy = (row.working || row.background) && !row.asking;
        const name = busy
            ? sweep(node.name, Object.assign({}, NAME, { opacity: dim }), "text-chrome")
            : ui.text(node.name, NAME, { color: "text-chrome", opacity: dim });
        const folder = node.pinned ? (row.open ? folderOpenPinned : folderPinned) : undefined;
        return indent(
            row,
            ui.dropZone({ key: `${row.key}\ndrop`, group: `sg\n${server.key}`, grow: 1, minW: 0, disabled: refuses(server, path), onDrop: dropInto(server, path) }, [
                frame(
                    row,
                    Object.assign(
                        {
                            label: node.name,
                            help: groupHint(server, path),
                            onPress: () => server.toggleCollapsed(row.collapseKey),
                        },
                        menu
                            ? {
                                  onContextMenu: (/** @type {UiEvent} */ event) =>
                                      void openMenu(row.key, label, lines, pointAt(event)),
                              }
                            : {},
                    ),
                    compact([
                        ui.box(SLOT, { opacity: dim }, [toggle(row.open, hot, folder)]),
                        name,
                        ui.spacer(),
                        hot && row.reorder && dragHandle(row, GROUP_DRAG + path, node.name, "Drag to reorder"),
                        ...groupEnd(row, hot, menu, label),
                    ]),
                ),
            ]),
        );
    }

    /** @param {Row} row @param {boolean} hot */
    function ungroupedRow(row, hot) {
        /** @type {ServerActions} */
        const server = row.server;
        const label = "Ungrouped actions";
        /** @type {MenuLine[]} */
        const lines = row.archiveView ? [] : [{ title: "New session", icon: "new-session", run: () => void server.newSession(undefined) }];
        const menu = lines.length > 0 ? () => void openMenu(row.key, label, lines, menuAt(row.key)) : undefined;
        const home = server.home();
        return indent(
            row,
            ui.dropZone({ key: `${row.key}\ndrop`, group: `sg\n${server.key}`, grow: 1, minW: 0, disabled: refuses(server, undefined), onDrop: dropInto(server, undefined) }, [
                frame(
                    row,
                    Object.assign(
                        {
                            label: "Ungrouped",
                            help: `Sessions in no group. Drop a session here to take it out of its group.\nNew sessions start in ${groups.shortFolder(home || "~", home)}.`,
                            onPress: () => server.toggleCollapsed(row.collapseKey),
                        },
                        menu
                            ? {
                                  onContextMenu: (/** @type {UiEvent} */ event) =>
                                      void openMenu(row.key, label, lines, pointAt(event)),
                              }
                            : {},
                    ),
                    compact([
                        ui.box(SLOT, [toggle(row.open, hot)]),
                        (row.working || row.background) && !row.asking
                            ? sweep("Ungrouped", NAME, "text-muted")
                            : ui.text("Ungrouped", NAME, { color: "text-muted" }),
                        ui.spacer(),
                        ...groupEnd(row, hot, menu, label),
                    ]),
                ),
            ]),
        );
    }

    /**
     * The Unread group's row: its count, which no sweep, spinner or question mark takes the place of, as something in
     * it nearly always runs. On hover its ⋯ menu button takes the count's place, as on other groups.
     * @param {Row} row @param {boolean} hot
     */
    function unreadRow(row, hot) {
        /** @type {ServerActions} */
        const server = row.server;
        const label = "Unread actions";
        const lines = [unreadToggle(), graceItem()];
        const menu = () => void openMenu(row.key, label, lines, menuAt(row.key));
        return indent(
            row,
            frame(
                row,
                {
                    label: "Unread",
                    help: "Sessions that are running, have background work running, are unread or wait for your answer. They're in their own groups too.",
                    onPress: () => server.toggleCollapsed(row.collapseKey),
                    onContextMenu: (/** @type {UiEvent} */ event) => void openMenu(row.key, label, lines, pointAt(event)),
                },
                compact([
                    ui.box(SLOT, [toggle(row.open, hot, UNREAD_ICON)]),
                    ui.text("Unread", NAME, { color: "text-chrome" }),
                    ui.spacer(),
                    ...groupEnd(row, hot, menu, label),
                ]),
            ),
        );
    }

    /** @param {Row} row @param {boolean} hot */
    function serverRow(row, hot) {
        /** @type {ServerActions} */
        const server = row.server;
        const label = "Server actions";
        /** @type {MenuLine[]} */
        const lines = row.archiveView
            ? []
            : [
                  { title: "New session", icon: "new-session", run: () => void server.newSession(undefined) },
                  { title: "New group…", icon: "folder-add-left", run: () => void server.newGroup() },
              ];
        const update = updateItem(server);
        if (update) lines.push(...(lines.length > 0 ? /** @type {MenuLine[]} */ (["separator", update]) : [update]));
        const menu = lines.length > 0 ? () => void openMenu(row.key, label, lines, menuAt(row.key)) : undefined;
        const connected = server.data.connected();
        const hint = [server.name()];
        if (!connected) hint.push("Not connected");
        else if (server.data.settings.missing()) hint.push("The plugin isn't installed on this server");
        if (update) hint.push("A new version of Session groups is out: update it from this server's menu");
        const home = server.home();
        if (home) hint.push(`Ungrouped sessions start in ${home}`);
        return indent(
            row,
            frame(
                row,
                Object.assign(
                    {
                        label: server.name(),
                        help: hint.join("\n"),
                        onPress: () => actions.toggleServerCollapsed(row.collapseKey),
                    },
                    menu
                        ? {
                              onContextMenu: (/** @type {UiEvent} */ event) =>
                                  void openMenu(row.key, label, lines, pointAt(event)),
                          }
                        : {},
                ),
                compact([
                    ui.box(SLOT, [toggle(row.open, hot, "server")]),
                    (row.working || row.background) && !row.asking
                        ? sweep(server.name(), Object.assign({}, NAME, { weight: "semibold" }), "text-chrome")
                        : ui.text(server.name(), NAME, { color: "text-chrome", weight: "semibold" }),
                    !connected && ui.text("Not connected", META, { color: "text-faint", truncate: true, shrink: true, minW: 0 }),
                    ui.spacer(),
                    ...groupEnd(row, hot, menu, label),
                ]),
            ),
        );
    }

    /** @param {Row} row */
    function noteRow(row) {
        // Its text starts where the titles do, after the slot.
        return ui.row(slot(row), { pl: FRAME.pl + SLOT.w + FRAME.gap, pr: 8, align: "center" }, [ui.text(row.text, NOTE_TEXT, { help: row.text })]);
    }

    /** @param {Row} row */
    function messageRow(row) {
        return ui.row(slot(row), { px: 8, align: "center" }, [ui.text(row.text, MESSAGE_TEXT)]);
    }

    /** @param {Row} row */
    function errorRow(row) {
        /** @type {ServerActions} */
        const server = row.server;
        return ui.row(slot(row), { pl: 8, pr: 4, gap: 8, align: "center" }, [
            ui.text("Could not load sessions.", { size: 12, color: "text-muted", truncate: true, grow: 1, shrink: true, minW: 0, help: row.message }),
            ui.button({ key: `${row.key}\nretry`, text: "Try again", variant: "neutral", size: "small", onPress: () => server.data.index.refresh() }),
        ]);
    }

    /** @param {Row} row */
    function loadingRow(row) {
        return ui.row(slot(row), { center: true }, [ui.loader({ size: 16 })]);
    }

    /** @param {Row} row */
    function separatorRow(row) {
        return ui.col(slot(row), { justify: "center", px: 4 }, [ui.divider()]);
    }

    /**
     * The Archive view's heading over the list: what the list shows, how many sessions are archived, and the way back.
     * It sits outside the list, so it stays in sight however far the archive scrolls.
     * @param {number} total
     */
    function archiveHeading(total) {
        return ui.row({ key: "sg-archive-head", w: "full", h: ROW, pl: FRAME.pl, gap: 6, align: "center" }, compact([
            ui.icon("archive", { size: 16, color: "icon-weak" }),
            ui.text("Archived", Object.assign({}, NAME, { color: /** @type {Color} */ ("text-chrome") })),
            total > 0 ? countBadge(total, false) : null,
            ui.spacer(),
            ui.frame(
                {
                    key: "sg-archive-back",
                    direction: "row",
                    h: 24,
                    pl: 4,
                    pr: 8,
                    gap: 2,
                    align: "center",
                    radius: 6,
                    hover: "surface-hover",
                    press: "surface-press",
                    hoverTransition: "instant",
                    shrink: false,
                    role: "button",
                    focusable: true,
                    label: "Back to sessions",
                    help: "Back to active sessions",
                    onPress: () => actions.toggleArchived(),
                },
                [
                    ui.icon("chevron-left", { size: 12, color: "icon-weak" }),
                    ui.text("Back to sessions", { size: 13, weight: "regular", lineHeight: 18, noWrap: true, color: "text-chrome" }),
                ],
            ),
        ]));
    }

    /** @param {Row} row */
    function renderRow(row) {
        building.clear();
        const node = drawRow(row);
        if (building.size > 0) beating.set(row.key, [...building]);
        else beating.delete(row.key);
        return node;
    }

    /** @param {Row} row */
    function drawRow(row) {
        const hot = isHot(row.key);
        switch (row.kind) {
            case "session":
                return sessionRow(row, hot);
            case "subagent":
                return subagentRow(row, hot);
            case "job":
                return jobRow(row, hot);
            case "group":
                return groupRow(row, hot);
            case "ungrouped":
                return ungroupedRow(row, hot);
            case "unread":
                return unreadRow(row, hot);
            case "server":
                return serverRow(row, hot);
            case "note":
                return noteRow(row);
            case "message":
                return messageRow(row);
            case "error":
                return errorRow(row);
            case "separator":
                return separatorRow(row);
            default:
                return loadingRow(row);
        }
    }

    // ---- Menus -----------------------------------------------------------------------------------------------------

    /**
     * Takes the user from a session's copy in the Unread group to its row in its group: opens that group and the groups
     * above it, or Ungrouped, and scrolls the row into view.
     * @param {ServerActions} server @param {string} id
     */
    function jumpToGroup(server, id) {
        reveal = sessionKey(server.key, id);
        server.expandTo(id);
        notify();
    }

    /**
     * Mark as read: the session leaves the Unread group at once, with no 5 minutes, even the one you're reading, unless
     * something goes on in it (the user's choice, 2026-12-23). It lets go once the session is read: until then, the group
     * keeps holding the session you're reading.
     * @param {ServerActions} server @param {string} id
     */
    async function markRead(server, id) {
        await server.markRead(id);
        const key = sessionKey(server.key, id);
        leaving.delete(key);
        if (kept && kept.key === key) kept = undefined;
        notify();
    }

    /**
     * A session's menu. Its copy in the Unread group jumps to its row in its group, where the others move it. With
     * `alt`, Option (Alt) held as it opens, a session that isn't archived has Delete… after Archive too.
     * @param {ServerActions} server @param {SessionEntry} entry @param {boolean} inUnread @param {boolean} [alt] @returns {MenuLine[]}
     */
    function sessionMenu(server, entry, inUnread, alt) {
        const id = entry.id;
        // Archiving or deleting a session with work going on stops it, so they ask first.
        const busy = server.goingOn(id);
        /** @type {MenuLine[]} */
        const lines = [
            server.unread(entry)
                ? { title: "Mark as read", icon: "outline-eye", run: () => void markRead(server, id) }
                : { title: "Mark as unread", icon: "outline-eye-slash", run: () => server.markUnread(id) },
            { title: "Rename…", icon: "edit", run: () => void server.renameSession(id) },
            "separator",
            inUnread
                ? { title: "Jump to group", icon: "outline-square-arrow", run: () => jumpToGroup(server, id) }
                : { title: "Move to group…", icon: "outline-square-arrow", run: () => void server.moveWithPicker(id) },
            "separator",
        ];
        const remove = { title: entry.empty && !busy ? "Delete" : "Delete…", icon: /** @type {IconName} */ ("trash"), danger: true, run: () => void server.deleteSession(id) };
        if (entry.archived)
            lines.push({ title: "Restore from archive", icon: "outline-undo", run: () => void server.setArchived(id, false) }, "separator", remove);
        // Nothing to keep in a session that never ran, so there's no archiving it.
        else if (entry.empty) lines.push(remove);
        else {
            lines.push({ title: busy ? "Archive…" : "Archive", icon: "archive", run: () => void server.archiveSession(id) });
            if (alt) lines.push(remove);
        }
        return lines;
    }

    /** @param {ServerActions} server @param {string} path @param {boolean} archived @param {boolean} [inArchive] @returns {MenuLine[]} */
    function groupMenu(server, path, archived, inArchive) {
        // In the Archive view only archived groups have a menu: restore or delete them. An active group there just
        // holds archived sessions in its tree.
        if (inArchive)
            return archived
                ? [
                      { title: "Restore group", icon: "outline-undo", run: () => void server.restoreGroup(path) },
                      "separator",
                      { title: "Delete group…", icon: "trash", danger: true, run: () => void server.deleteGroup(path) },
                  ]
                : [];
        return [
            { title: "New session", icon: "new-session", run: () => void server.newSession(path) },
            "separator",
            { title: "New subgroup…", icon: "folder-add-left", run: () => void server.newGroup(path) },
            { title: "Edit group…", icon: "edit", run: () => void server.editGroup(path) },
            server.isPinned(path)
                ? { title: "Unpin group", icon: unpinIcon, run: () => server.togglePinned(path) }
                : { title: "Pin group", icon: pinIcon, run: () => server.togglePinned(path) },
            "separator",
            archived
                ? { title: "Restore group", icon: "outline-undo", run: () => void server.restoreGroup(path) }
                : { title: "Archive group", icon: "archive", run: () => void server.archiveGroup(path) },
            { title: "Delete group…", icon: "trash", danger: true, run: () => void server.deleteGroup(path) },
        ];
    }

    /** A group's tooltip: its path, whether it's pinned or archived, and where its new sessions start. @param {ServerActions} server @param {string} path */
    function groupHint(server, path) {
        const lines = [groups.displayPath(path)];
        if (server.isPinned(path)) lines.push("Pinned");
        if (server.isGroupArchived(path)) lines.push("Archived");
        const folder = server.folderFor(path);
        if (folder) {
            const where = groups.shortFolder(folder.directory, server.home());
            const source = folder.from === path ? "" : folder.from ? ` (from ${groups.nameOf(folder.from)})` : " (home folder)";
            lines.push(`New sessions start in ${where}${source}`);
        }
        return lines.join("\n");
    }

    // ---- The section -----------------------------------------------------------------------------------------------

    function toolbar() {
        const target = actions.target();
        const archived = actions.showArchived();
        const searchHint = archived ? "Search archived sessions and groups" : "Search sessions and groups";
        // Under the line over the section, from 2.7.0, the field has as much room below it, down to the first row's
        // icon, as above it, up to the line (the user's choice, measured 2026-12-30, Desktop 2.7.0).
        return ui.row({ key: "sg-toolbar", w: "full", gap: 2, align: "center", mb: ruleOnTop ? 3 : 0 }, [
            ui.field({
                key: SEARCH_KEY,
                editor: search,
                label: searchHint,
                placeholder: searchHint,
                icon: "magnifying-glass",
                size: "small",
                clearable: query.length > 0,
                keys: ["Escape"],
                grow: 1,
                shrink: true,
                minW: 0,
                // Its border lines up with the rows' icons, and the app's over the section, at 23 points (the user's
                // choice, measured 2026-12-30, Desktop 2.7.0).
                ml: 9,
                mr: 2,
            }),
            tool({
                key: "sg-new-group",
                icon: "folder-add-left",
                label: "New group",
                help: archived ? "Go back to your sessions to make a group" : actions.multiple() && target ? `New group on ${target.name()}` : "New group",
                disabled: archived,
                onPress: () => {
                    if (target) void target.newGroup();
                },
            }),
            tool({
                key: "sg-archived",
                icon: "archive",
                label: archived ? "Back to active sessions" : "Show archived sessions and groups",
                help: archived ? "Back to active sessions" : "Show archived sessions and groups",
                pressed: archived,
                onPress: () => actions.toggleArchived(),
            }),
            moreButton(),
        ]);
    }

    /**
     * The ⋮ button. While a newer version of the plugin is out and the menu hasn't shown it yet, the unread dot sits on
     * its corner; opening the menu takes it away.
     */
    function moreButton() {
        const unseen = actions.updateUnseen();
        const hint = unseen ? "More: a new version of Session groups is out" : "More";
        return ui.box({ key: "sg-more-box", shrink: false }, compact([
            tool({
                key: MORE_KEY,
                icon: "dots-vertical",
                label: hint,
                help: hint,
                menuTrigger: true,
                onPress: () => {
                    // Its items are read now, before the dot goes and the toolbar draws again.
                    const lines = moreMenu();
                    actions.seeUpdate();
                    void openMenu(MORE_KEY, "More", lines, { anchorKey: MORE_KEY });
                },
            }),
            unseen && ui.box(DOT, { key: "sg-more-dot", pin: { top: 2, right: 2 }, fill: "accent", role: "img", label: "A new version is out" }),
        ]));
    }

    /** Shows or hides the Unread group, in the ⋮ menu and the Unread group's own. @returns {MenuItem} */
    function unreadToggle() {
        return { title: actions.showUnread() ? "Hide Unread" : "Show Unread", icon: UNREAD_ICON, run: () => actions.toggleUnread() };
    }

    /**
     * How long a session you read stays in the Unread group once you leave it, with a tick by the one picked, after
     * Hide Unread.
     * @returns {MenuItem}
     */
    function graceItem() {
        const picked = actions.unreadGrace();
        return {
            title: "Unread grace period",
            icon: graceIcon,
            children: GRACE_MINUTES.map((minutes) => ({
                title: minutes === 0 ? "None" : minutes === 1 ? "1 min" : `${minutes} mins`,
                checked: minutes === picked,
                run: () => actions.setUnreadGrace(minutes),
            })),
        };
    }

    /**
     * The order every list of groups is in, with a tick by the one picked in its submenu, and a line before the manual
     * orders. Desktop 2.6.7 draws no `detail` on an item with a submenu, so its title can't say which one that is.
     * @returns {MenuItem}
     */
    function sortItem() {
        const picked = actions.groupSort();
        return {
            title: "Sort groups by",
            icon: SORT_ICON,
            children: groups.GROUP_SORTS.flatMap((sort) => {
                /** @type {MenuLine} */
                const item = { title: SORT_TITLES[sort], checked: sort === picked, run: () => actions.setGroupSort(sort) };
                return sort === "manual-top" ? ["separator", item] : [item];
            }),
        };
    }

    /**
     * Update Session groups, while a newer version of the plugin is out for the server; grayed out while it installs.
     * @param {ServerActions} server @returns {MenuItem | undefined}
     */
    function updateItem(server) {
        const status = server.pluginUpdate();
        if (!status) return undefined;
        if (status.updating) return { title: "Updating Session groups…", icon: UPDATE_ICON, enabled: false, run: () => {} };
        return Object.assign(
            { title: "Update Session groups", icon: /** @type {IconName} */ (UPDATE_ICON), run: () => void server.updatePlugin() },
            status.latest ? { detail: status.latest } : {},
        );
    }

    /** The toolbar's ⋮ menu: the Unread group's items, Sort groups by, then Sync animations and Refresh, and Settings… last, with Update Session groups on top while a newer version is out for the app's own server. @returns {MenuLine[]} */
    function moreMenu() {
        const own = actions.own();
        const update = own && updateItem(own);
        /** @type {MenuLine[]} */
        const lines = update ? [update, "separator"] : [];
        // The grace period shows only while the Unread group does (the user's choice, 2026-12-23).
        return lines.concat(actions.showUnread() ? [unreadToggle(), graceItem()] : [unreadToggle()], [
            "separator",
            sortItem(),
            "separator",
            {
                title: "Sync animations",
                icon: "outline-wave-audio",
                checked: actions.syncAnimations(),
                run: () => actions.toggleSyncAnimations(),
            },
            { title: "Refresh", icon: "refresh", enabled: !actions.refreshing(), run: () => actions.refresh() },
            "separator",
            { title: "Settings…", icon: "settings-gear", run: () => Layout.OpenSettings(SETTINGS_PAGE) },
        ]);
    }

    /**
     * The rule under the list, which sets the section apart from the app's own list. Dragging it sets how tall the
     * list is; rows shorter than that leave empty space above it.
     */
    function grip() {
        const active = gripHovered || dragging !== undefined;
        return ui.box(
            {
                key: "sg-grip",
                w: "full",
                h: 13,
                center: true,
                cursor: "ns-resize",
                role: "none",
                label: "Resize session groups",
                help: "Drag to resize",
                onHover: (/** @type {UiEvent} */ event) => {
                    if (gripHovered === !!event.entered) return;
                    gripHovered = !!event.entered;
                    hover.Fire();
                },
                onDrag: (/** @type {UiEvent} */ event) => {
                    if (event.phase === "down") {
                        dragStart = lineAt || 0;
                        return;
                    }
                    if (event.phase === "move") {
                        const height = Math.min(HEIGHT.max, Math.max(HEIGHT.min, Math.round(dragStart + (event.dy || 0))));
                        if (dragging === height) return;
                        dragging = height;
                        return hover.Fire();
                    }
                    const height = dragging;
                    dragging = undefined;
                    if (event.cancelled || height === undefined) return hover.Fire();
                    lineAt = height;
                    world.prefs.update((draft) => {
                        draft.height = height;
                    });
                    hover.Fire();
                },
            },
            [ui.divider({ w: "full", color: active ? "border-strong" : "border-weak" })],
        );
    }

    /**
     * The rule over the section, as the one under its list looks at rest. It can't be dragged: the app's rows above it
     * keep their height. It sits at the top of its box, which with the section's gap under it sets the space down to
     * the search field. See .decisions/sidebar-position.md.
     */
    const topRule = () =>
        ui.col({ key: "sg-top-rule", w: "full", h: TOP_RULE, role: "none" }, [ui.divider({ w: "full", color: "border-weak" })]);

    /**
     * Places the line under the list for rows that are `total` tall. Rows that grow first take the empty space above
     * the line, then push the line down, at most to `HEIGHT.grow`. Rows that shrink bring a pushed line back up,
     * never above where the user left it, and then leave empty space above it. Rows that load don't move it.
     * @param {number} total
     * @param {boolean} loading
     * @param {number} rest The height the user left the list at.
     * @returns {number}
     */
    function place(total, loading, rest) {
        const last = placed;
        placed = { total, loading, rest };
        if (lineAt === undefined || rest !== last.rest) lineAt = rest;
        else if (loading || last.loading) return lineAt;
        // A list that already scrolled stays as tall as the user left it.
        else if (total > last.total) {
            if (last.total <= lineAt) lineAt = Math.max(lineAt, Math.min(total, HEIGHT.grow));
        } else if (total < last.total) lineAt = Math.max(rest, Math.min(lineAt, total));
        return lineAt;
    }

    /** @param {View} view */
    function section(view) {
        still = !!view.reducedMotion;
        syncAnimations();
        const list = rows();
        const archived = built.archived;
        const space = 6;
        // The Archive view's heading takes its room from the list's, so the line under the list stays put.
        const heading = archived === undefined ? 0 : ROW + space;
        let total = heading;
        for (const row of list) total += row.height + (row.top || 0);
        const loading = list.some((row) => row.kind === "loading" || row.kind === "error");
        const line = place(total, loading, world.prefs.get().height);
        const height = dragging !== undefined ? dragging : line;
        // The list scrolls when the index changes, so it's passed once and cleared, for the next session to scroll too.
        /** @type {number | undefined} */
        let scrollTo;
        if (reveal) {
            const at = list.findIndex((row) => row.key === reveal);
            if (at >= 0) {
                scrollTo = at;
                reveal = undefined;
            }
        }
        // A leaving session's row draws again as its wheel drains, and a group's or Ungrouped's as a group's drag starts
        // or ends, to take it or not.
        const clock = Date.now();
        const versions = list.map((row) => {
            const kinds = beating.get(row.key);
            const refused = row.kind === "group" ? refuses(row.server, row.node.path) : row.kind === "ungrouped" && refuses(row.server, undefined);
            return (
                (isHot(row.key) ? "hot" : "") +
                (refused ? "-" : "") +
                (row.until !== undefined ? `:${Math.ceil((row.until - clock) / 1000)}` : "") +
                (kinds ? `~${kinds.map((kind) => beats[kind]).join(",")}` : "")
            );
        });
        // Each view is its own list in its own box. Switching swaps one for the other, fading the new one in at its
        // top, instead of one list animating rows out and in and changing its groups in place. The first draw doesn't
        // fade.
        const archiveView = archived !== undefined;
        const enter = drawn && !still ? "fade" : "none";
        drawn = true;
        return ui.col({ key: "sg-body", w: "full", gap: space }, [
            ui.col(
                { key: archiveView ? "sg-archive-view" : "sg-active-view", w: "full", gap: space, enter, exit: "none" },
                compact([
                    archived !== undefined ? archiveHeading(archived) : null,
                    ui.virtualList({
                        key: archiveView ? "sg-archive-list" : "sg-list",
                        w: "full",
                        h: Math.max(ROW, height - heading),
                        count: list.length,
                        estimatedRowHeight: ROW + GAP,
                        version: `${changed.Version()}:${view.dark}:${still}`,
                        rowVersions: versions,
                        rowKey: (at) => list[at].key,
                        renderRow: (at) => renderRow(list[at]),
                        scrollToIndex: scrollTo,
                        role: "list",
                        label: archiveView ? "Archived sessions and groups" : "Session groups",
                    }),
                ]),
            ),
            grip(),
        ]);
    }

    return {
        /**
         * The search field draws again as it's typed in, focused or left, which the editor's version follows; the
         * list only as its data or hovering changes, or the wheels of sessions leaving the Unread group drain.
         * @param {View} view
         */
        render: (view) =>
            ui.col(
                { key: "sg-section", w: "full", gap: 6 },
                compact([
                    ruleOnTop && topRule(),
                    view.Memo("sg-toolbar", `${changed.Version()}:${search.Version()}:${view.dark}`, toolbar),
                    view.Memo("sg-body", `${changed.Version()}:${hover.Version()}:${countdown.Version()}:${beat.Version()}:${view.dark}:${!!view.reducedMotion}`, () => section(view)),
                ]),
            ),
        /** Puts the keyboard in the search field. */
        focusSearch: () => search.Focus(),
        /** Types into the search field, as demo scenes do. @param {string} text */
        setSearch(text) {
            search.SetText(text);
            setQuery(text);
        },
        /**
         * Sessions read and left a while ago, `ago` milliseconds, which leave the Unread group as their time is up, in
         * place of any before. Demo scenes set them.
         * @param {{ server: string, id: string, ago: number }[]} list
         */
        setLeaving(list) {
            leaving.clear();
            kept = undefined;
            const at = Date.now();
            for (const item of list) leaving.set(sessionKey(item.server, item.id), at - item.ago);
            startCountdown();
            notify();
        },
    };
}

/**
 * The current session's group in its header; a press moves the session.
 * @param {WindowContext} ctx
 * @param {{ actions: import("./actions").Actions, changed: ScriptSignal<[]> }} deps
 */
function createHeader(ctx, deps) {
    const { actions, changed } = deps;
    const Sessions = ctx.GetService("Sessions");
    const Servers = ctx.GetService("Servers");

    /** The session the header shows, when it's a root session on a shown server, with that server's actions. @param {string} id */
    function find(id) {
        const routed = Sessions.Routed();
        const key = routed && routed.id === id ? routed.serverId : Servers.Current() || "local";
        const server = actions.forServer(key);
        if (!server) return undefined;
        const held = Sessions.Get(id, key);
        if (held && held.parentId) return undefined;
        return { server, id };
    }

    /** @param {View} view @param {SlotProps} props */
    function render(view, props) {
        const id = props.sessionId;
        if (!id) return null;
        return view.Memo("sg-header", `${changed.Version()}:${id}:${!!props.compact}`, () => {
            const found = find(id);
            if (!found) return null;
            const entry = found.server.data.index.get(id);
            const path = entry && entry.group;
            const hint = path ? `In ${groups.displayPath(path)}. Click to move.` : "Move to a group";
            const move = () => void found.server.moveWithPicker(id);
            if (!path || props.compact)
                return ui.iconButton({ key: "sg-header-group", icon: "folder", label: hint, help: hint, variant: "ghost-muted", size: "small", onPress: move });
            return ui.button({ key: "sg-header-group", icon: "folder", text: groups.nameOf(path), help: hint, variant: "ghost-muted", size: "small", onPress: move });
        });
    }

    return { render, find };
}

module.exports = { createSidebar, createHeader, versionAtLeast };
