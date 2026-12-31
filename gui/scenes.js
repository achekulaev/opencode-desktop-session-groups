// The made-up groups and sessions demo mode shows, and the scenes that show them for screenshots. When the sidebar
// learns to show something new, show it here too. Every title is unique, across servers too, since scenes name
// sessions by title. `npm run demo` and `npm run build` check the scenes in Node.

const { withAncestors, GROUP_SORTS } = require("./groups");
const { AGENT_TOOLS } = require("./tools");

/**
 * How long ago something last happened: "now", or minutes, hours, days or weeks, such as "5m" or "2w".
 * @typedef {string} Ago
 */

/**
 * How a session's last run went, as its row shows it:
 * - `read`, the default: it finished, and you've seen it.
 * - `unread`: it finished since you last opened it. A dot, and a dark, bold title.
 * - `failed`: unread, and its last run failed. A red dot.
 * - `running`: it's working now. A spinner, and a shimmering title.
 * - `asking`: it's waiting for your answer to a question. A question mark, and a dark, bold title.
 * - `new`: it never ran. Its menu offers Delete instead of Archive.
 * @typedef {"read" | "unread" | "failed" | "running" | "asking" | "new"} DemoState
 */

/**
 * @typedef {object} DemoGroup
 * @property {string} path
 * @property {string} [directory] Where its new sessions start; `~` is the world's home folder.
 * @property {string} [context]
 * @property {boolean} [archived] Archived with its subgroups; give its sessions `archived` too.
 */

/**
 * A background job still running, listed under the session that started it, before its subagents.
 * @typedef {object} DemoJob
 * @property {"shell" | "codemode" | "image" | "video"} kind
 * @property {string} title A shell command, or the file an image or video goes to.
 * @property {Ago} ago When it started.
 */

/**
 * @typedef {object} DemoSubagent
 * @property {string} title
 * @property {Ago} ago
 * @property {boolean} [running]
 * @property {boolean} [asking] Waiting for your answer to a question, which marks every session above it too.
 * @property {DemoJob[]} [jobs] Background work still running, which marks every session above it too.
 * @property {DemoSubagent[]} [subagents] In the order they started. The sidebar lists them newest first, by `ago`.
 */

/**
 * @typedef {object} DemoSession
 * @property {string} title
 * @property {string} [group] Its group's path. Without one, it's in Ungrouped.
 * @property {Ago} ago
 * @property {DemoState} [state]
 * @property {DemoJob[]} [jobs] Background work, such as a shell command, still running. While the session isn't
 *     running, a pulsing dot and a sweeping title.
 * @property {boolean} [archived]
 * @property {string} [directory] The folder it runs in, which search shows. Defaults to where new sessions in its group start.
 * @property {DemoSubagent[]} [subagents] In the order they started. The sidebar lists them newest first, by `ago`.
 */

/**
 * One server's made-up groups and sessions.
 * @typedef {object} DemoServer
 * @property {string} name As the app's Settings lists the server.
 * @property {string} home The made-up user's home folder on the server.
 * @property {DemoGroup[]} groups Groups with a default folder or context, and empty ones. Groups that only hold sessions need no entry.
 * @property {DemoSession[]} sessions
 * @property {false} [connected] False: the app lost its connection to the server after its sessions loaded.
 * @property {false} [plugin] False: the plugin isn't installed on the server, so it keeps no groups of its own.
 * @property {string} [update] A newer version of the plugin is out for the server: its version, such as `1.3.0`.
 * @property {string[]} [toolsOff] Agent tools Settings › Session groups shows turned off, by the names agents call
 *     them by, such as `session_groups_move`.
 * @property {false} [toolSettings] False: the plugin there is from before Settings could turn its agent tools off.
 * @property {false} [agentTools] False: Settings › Session groups shows all the agent tools turned off there.
 */

/**
 * Made-up groups and sessions: the app's own server's, and other servers'. With other servers, the sidebar shows a
 * section for each server.
 * @typedef {DemoServer & { servers?: DemoServer[] }} DemoWorld
 */

/**
 * A world, and how the sidebar shows it for one screenshot. Sessions and subagents are named by their titles.
 * @typedef {object} Scene
 * @property {string} id What `DEMO_SCENE` picks the scene by.
 * @property {string} title
 * @property {string} description
 * @property {DemoWorld} world
 * @property {string} current The session or subagent you're reading, which the sidebar highlights.
 * @property {string[]} [collapsed] Groups shown collapsed, by path, on every server that has them.
 * @property {string[]} [pinned] Groups pinned, by path, on every server that has them: each list of groups shows them first.
 * @property {boolean} [ungroupedCollapsed] Collapses the Ungrouped section of every server.
 * @property {string[]} [collapsedServers] Server sections shown collapsed, by server name.
 * @property {string[]} [expanded] Sessions and subagents whose subagents show.
 * @property {boolean} [showArchived] The Archive view is open.
 * @property {boolean} [showUnread] The Unread group shows on top of each server's groups.
 * @property {import("./groups").GroupSort} [groupSort] The order groups are listed in, as Sort groups by picks it. By
 *     name A to Z unless it says otherwise.
 * @property {{ title: string, ago: Ago }[]} [leaving] Sessions you read and left `ago`, under 5m, which stay in the
 *     Unread group until 5 minutes after you left them, their wheels draining. They need to be read.
 * @property {string} [query] Typed into the search field.
 */

/** @type {DemoWorld} */
const world = {
    name: "Alex's MacBook Pro",
    home: "/Users/alex",
    groups: [
        {
            path: "Acme Store",
            directory: "~/code/acme-store",
            context: "Acme's online store: a TypeScript monorepo. Use pnpm, and run the tests with pnpm test.",
        },
        { path: "Acme Store/Mobile app", directory: "~/code/acme-mobile" },
        { path: "Acme Store/Holiday sale", archived: true },
        { path: "Open source", directory: "~/oss/quickparse" },
    ],
    sessions: [
        {
            title: "Fix rounding in invoice totals",
            group: "Acme Store/Checkout",
            ago: "3m",
            state: "running",
            subagents: [
                { title: "Find where totals are rounded", ago: "6m" },
                {
                    title: "Run the checkout tests",
                    ago: "1m",
                    running: true,
                    subagents: [{ title: "Bisect the flaky tax test", ago: "2m", running: true }],
                },
            ],
        },
        { title: "Add Apple Pay to checkout", group: "Acme Store/Checkout", ago: "12m", state: "unread" },
        { title: "Retry failed payment webhooks", group: "Acme Store/Checkout", ago: "2h" },
        { title: "Coupon codes apply twice", group: "Acme Store/Checkout", ago: "2w", archived: true },

        {
            title: "Upgrade React Native to 0.76",
            group: "Acme Store/Mobile app",
            ago: "1m",
            state: "running",
            subagents: [
                {
                    title: "Check native modules for 0.76",
                    ago: "now",
                    running: true,
                    subagents: [{ title: "Patch the camera module", ago: "4m" }],
                },
            ],
        },
        { title: "Push notification opt-in screen", group: "Acme Store/Mobile app", ago: "1d" },
        { title: "Add tests for the cart screen", group: "Acme Store/Mobile app", ago: "3w", archived: true },

        { title: "Weekly dependency updates", group: "Acme Store", ago: "8m" },
        { title: "Pick a feature flag service", group: "Acme Store", ago: "4m", state: "asking" },
        { title: "Move CI to GitHub Actions", group: "Acme Store", ago: "35m", state: "failed" },
        { title: "Write release notes for 2.3", group: "Acme Store", ago: "3d" },
        { title: "Plan the Q3 roadmap", group: "Acme Store", ago: "5w", archived: true },

        { title: "Holiday banner on the home page", group: "Acme Store/Holiday sale", ago: "6w", archived: true },
        { title: "Gift card checkout", group: "Acme Store/Holiday sale", ago: "7w", archived: true },

        {
            title: "Triage new issues",
            group: "Open source",
            ago: "1h",
            state: "unread",
            jobs: [{ kind: "codemode", title: "Label this week's issues", ago: "1h" }],
        },
        {
            title: "Deploy the docs site",
            group: "Open source",
            ago: "5m",
            jobs: [{ kind: "shell", title: "gh run watch 8812 --repo quickparse/docs --exit-status", ago: "5m" }],
        },
        {
            title: "Release quickparse 1.0",
            group: "Open source",
            ago: "2m",
            state: "running",
            jobs: [
                { kind: "shell", title: "pnpm test --watch", ago: "4m" },
                { kind: "image", title: "release-banner.png", ago: "1m" },
            ],
            subagents: [
                { title: "Draft the changelog", ago: "6m" },
                { title: "Check for breaking changes", ago: "now", asking: true },
            ],
        },
        { title: "Review PR: parser test coverage", group: "Open source", ago: "4h" },
        {
            title: "Docs: plugin API examples",
            group: "Open source",
            ago: "2d",
            subagents: [{ title: "Collect examples from issues", ago: "2d" }],
        },

        { title: "Compare vector databases", group: "Research", ago: "5d" },
        { title: "Benchmark JSON parsers", group: "Research", ago: "2w" },

        { title: "Regex for UK postcodes", ago: "20m", directory: "~" },
        { title: "Rename photos by date taken", ago: "1d", directory: "~/Pictures" },
    ],
};

/** @type {DemoServer} Another machine the app connects to over SSH, with groups of its own. One shares a name with a group on the Mac. */
const devBox = {
    name: "Linux dev box",
    home: "/home/alex",
    groups: [
        { path: "Acme Store", directory: "~/acme-store", context: "The store's staging copy. Load tests run here, never on the Mac." },
        { path: "Infra", directory: "~/infra" },
    ],
    sessions: [
        { title: "Load-test the checkout API", group: "Acme Store", ago: "2m", state: "running" },
        { title: "Profile slow search queries", group: "Acme Store", ago: "25m", state: "unread" },
        { title: "Tune Postgres autovacuum", group: "Infra", ago: "6m", state: "asking" },
        { title: "Rotate TLS certificates", group: "Infra", ago: "3h" },
        { title: "Clean up old Docker images", ago: "1d", directory: "~" },
    ],
};

/** @type {DemoServer} A server whose connection dropped after its sessions loaded. */
const oldLaptop = {
    name: "Old laptop",
    home: "/Users/alex",
    groups: [{ path: "Side projects", directory: "~/side" }],
    sessions: [
        { title: "Port the blog to Astro", group: "Side projects", ago: "4d" },
        { title: "Sort the downloads folder", ago: "1w", directory: "~/Downloads" },
    ],
    connected: false,
};

/** @type {DemoServer} A server without the plugin: its groups come from its sessions alone. */
const homeServer = {
    name: "Home server",
    home: "/home/alex",
    groups: [],
    sessions: [
        { title: "Back up the photo library", group: "Chores", ago: "2d" },
        { title: "Update Home Assistant", ago: "5h", directory: "~" },
    ],
    plugin: false,
};

/** @type {DemoServer} A server with a Session groups from before its agent tools could be turned off. */
const ciRunner = {
    name: "CI runner",
    home: "/home/ci",
    groups: [{ path: "Nightly", directory: "~/builds" }],
    sessions: [{ title: "Why did the nightly build fail?", group: "Nightly", ago: "9h" }],
    toolSettings: false,
};

/** @type {Scene[]} The first scene is the one `npm run demo` starts with. */
const scenes = [
    {
        id: "overview",
        title: "Overview",
        description: "The Unread group, a pinned group, groups and subgroups, running, unread and waiting sessions, subagents: the README's screenshot",
        world,
        current: "Weekly dependency updates",
        collapsed: ["Acme Store/Mobile app", "Open source", "Research"],
        pinned: ["Open source"],
        ungroupedCollapsed: true,
        expanded: ["Fix rounding in invoice totals"],
        showUnread: true,
    },
    {
        id: "subagents",
        title: "Subagents",
        description: "Nested subagents, and the subagent you're reading under its collapsed session",
        world,
        current: "Patch the camera module",
        collapsed: ["Open source", "Research"],
        ungroupedCollapsed: true,
        expanded: ["Fix rounding in invoice totals", "Run the checkout tests"],
    },
    {
        id: "questions",
        title: "Questions",
        description: "Sessions waiting for your answer, one of them for a subagent's, and a collapsed group holding one",
        world,
        current: "Review PR: parser test coverage",
        collapsed: ["Acme Store", "Research"],
        ungroupedCollapsed: true,
        expanded: ["Release quickparse 1.0"],
    },
    {
        id: "background",
        title: "Background work",
        description: "Sessions whose background work still runs after their agent is done, and that work listed under its session",
        world,
        current: "Review PR: parser test coverage",
        collapsed: ["Acme Store", "Research"],
        ungroupedCollapsed: true,
        expanded: ["Deploy the docs site", "Triage new issues", "Release quickparse 1.0"],
    },
    {
        id: "search",
        title: "Search",
        description: "Matches across groups, archived sessions and subagents included",
        world,
        current: "Weekly dependency updates",
        query: "test",
    },
    {
        id: "unread",
        title: "Unread",
        description: "The Unread group on top: running, waiting and unread sessions, and one with background work, which stay in their own groups too",
        world,
        current: "Weekly dependency updates",
        collapsed: ["Acme Store/Mobile app", "Open source", "Research"],
        ungroupedCollapsed: true,
        showUnread: true,
    },
    {
        id: "leaving",
        title: "Leaving Unread",
        description: "Sessions you read and left stay in the Unread group for 5 minutes, a wheel by their time draining",
        world,
        current: "Weekly dependency updates",
        collapsed: ["Acme Store/Mobile app", "Open source", "Research"],
        ungroupedCollapsed: true,
        showUnread: true,
        leaving: [
            { title: "Regex for UK postcodes", ago: "1m" },
            { title: "Review PR: parser test coverage", ago: "3m" },
        ],
    },
    {
        id: "sort",
        title: "Sort groups by",
        description: "Groups by recent activity, subgroups too: the group whose session ran last on top, and an empty group last",
        world: Object.assign({}, world, {
            groups: world.groups.concat([{ path: "Ideas" }]),
            sessions: world.sessions.concat([{ title: "Summarize the vector database results", group: "Research", ago: "now", state: "running" }]),
        }),
        current: "Weekly dependency updates",
        collapsed: ["Acme Store/Checkout", "Acme Store/Mobile app", "Open source", "Research"],
        ungroupedCollapsed: true,
        groupSort: "recent",
    },
    {
        id: "archive",
        title: "Archive",
        description: "The Archive view: archived sessions and an archived group in their group tree, with the way back",
        world,
        current: "Weekly dependency updates",
        showArchived: true,
    },
    {
        id: "servers",
        title: "Servers",
        description: "A section for each server the app lists, each with its own groups",
        world: Object.assign({}, world, { servers: [devBox] }),
        current: "Load-test the checkout API",
        collapsed: ["Acme Store/Checkout", "Acme Store/Mobile app", "Open source", "Research"],
        ungroupedCollapsed: true,
    },
    {
        id: "server-states",
        title: "Server states",
        description: "A server whose connection dropped, and one without the plugin",
        world: Object.assign({}, world, { servers: [devBox, oldLaptop, homeServer] }),
        current: "Weekly dependency updates",
        collapsedServers: ["Alex's MacBook Pro", "Linux dev box"],
    },
    {
        id: "updates",
        title: "Updates",
        description: "A new version of the plugin is out: a dot on the ⋮ button and Update Session groups in its menu, and in another server's menu",
        world: Object.assign({}, world, { update: "1.3.0", servers: [Object.assign({}, devBox, { update: "1.3.0" })] }),
        current: "Weekly dependency updates",
        collapsed: ["Acme Store/Checkout", "Acme Store/Mobile app", "Open source", "Research"],
        ungroupedCollapsed: true,
    },
    {
        id: "settings",
        title: "Settings",
        description: "Settings › Session groups, from ⋮ › Settings…: each server's agent tools, some off, and servers that can't show theirs",
        world: Object.assign({}, world, {
            toolsOff: ["session_groups_archive"],
            servers: [Object.assign({}, devBox, { toolsOff: ["session_groups_create", "session_groups_move"] }), ciRunner, oldLaptop, homeServer],
        }),
        current: "Weekly dependency updates",
        collapsedServers: ["Alex's MacBook Pro", "Linux dev box"],
    },
];

const UNITS = { m: 60000, h: 3600000, d: 86400000, w: 604800000 };

/** How many milliseconds ago. @param {Ago} ago */
const agoMs = (ago) => (ago === "now" ? 10000 : Number(ago.slice(0, -1)) * UNITS[/** @type {keyof typeof UNITS} */ (ago.slice(-1))]);

/** What's wrong with the scene, such as a title that names no session. Empty when nothing is. @param {Scene} scene */
function sceneProblems(scene) {
    /** @type {string[]} */
    const problems = [];
    /** @type {Set<string>} */
    const titles = new Set();
    /** @type {Set<string>} */
    const parents = new Set();
    /** @param {DemoSession | DemoSubagent} session */
    const visit = (session) => {
        const { title, subagents, jobs } = session;
        if (titles.has(title)) problems.push(`two sessions are titled "${title}"`);
        titles.add(title);
        if ((subagents && subagents.length > 0) || (jobs && jobs.length > 0)) parents.add(title);
        for (const job of jobs || []) if (!/^(now|\d+[mhdw])$/.test(job.ago)) problems.push(`"${title}": a job's ago is not now or a number of m, h, d or w`);
        if (subagents) subagents.forEach(visit);
    };
    const servers = [scene.world].concat(scene.world.servers || []);
    /** @type {Set<string>} */
    const names = new Set();
    /** @type {string[]} */
    const paths = [];
    /** Root sessions' states, by title. @type {Map<string, DemoState>} */
    const states = new Map();
    for (const server of servers) {
        if (names.has(server.name)) problems.push(`two servers are named "${server.name}"`);
        names.add(server.name);
        if (server.update !== undefined && !/^\d+\.\d+\.\d+$/.test(server.update)) problems.push(`"${server.name}": update is not a version such as 1.3.0`);
        for (const name of server.toolsOff || [])
            if (!AGENT_TOOLS.some((tool) => tool.name === name)) problems.push(`"${server.name}": toolsOff names no tool "${name}"`);
        for (const session of server.sessions) {
            if (!/^(now|\d+[mhdw])$/.test(session.ago)) problems.push(`"${session.title}": ago is not now or a number of m, h, d or w`);
            visit(session);
            states.set(session.title, session.state || "read");
            if (session.group) paths.push(session.group);
        }
        for (const group of server.groups) paths.push(group.path);
    }
    const groups = withAncestors(paths);
    if (!titles.has(scene.current)) problems.push(`current: no session is titled "${scene.current}"`);
    for (const title of scene.expanded || [])
        if (!parents.has(title)) problems.push(`expanded: no session titled "${title}" has subagents or background jobs`);
    for (const path of scene.collapsed || []) if (!groups.has(path)) problems.push(`collapsed: there is no group ${path}`);
    for (const path of scene.pinned || []) if (!groups.has(path)) problems.push(`pinned: there is no group ${path}`);
    for (const name of scene.collapsedServers || [])
        if (!names.has(name)) problems.push(`collapsedServers: no server is named "${name}"`);
    if (scene.groupSort !== undefined && !GROUP_SORTS.includes(scene.groupSort))
        problems.push(`groupSort: "${scene.groupSort}" is not one of ${GROUP_SORTS.join(", ")}`);
    for (const { title, ago } of scene.leaving || []) {
        if (states.get(title) !== "read") problems.push(`leaving: no read session is titled "${title}"`);
        if (!/^(now|[1-4]m)$/.test(ago)) problems.push(`leaving: "${title}" was left ${ago} ago, not now or 1m to 4m`);
    }
    return problems.map((problem) => `${scene.id}: ${problem}`);
}

module.exports = { scenes, agoMs, sceneProblems };
