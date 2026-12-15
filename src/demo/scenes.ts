import type { DemoServer, DemoWorld, Scene } from "./scene"

/**
 * The made-up groups and sessions demo mode shows. When the panel learns to show something new, show it here too.
 * Every title is unique, across servers too, since scenes name sessions by title.
 */
const world: DemoWorld = {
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
          subagents: [{ title: "Bisect the flaky tax test", ago: "2m" }],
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

    { title: "Triage new issues", group: "Open source", ago: "1h", state: "unread" },
    {
      title: "Release quickparse 1.0",
      group: "Open source",
      ago: "2m",
      state: "running",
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
}

/** Another machine the app connects to over SSH, with groups of its own. One shares a name with a group on the Mac. */
const devBox: DemoServer = {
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
}

/** A server whose connection dropped after its sessions loaded. */
const oldLaptop: DemoServer = {
  name: "Old laptop",
  home: "/Users/alex",
  groups: [{ path: "Side projects", directory: "~/side" }],
  sessions: [
    { title: "Port the blog to Astro", group: "Side projects", ago: "4d" },
    { title: "Sort the downloads folder", ago: "1w", directory: "~/Downloads" },
  ],
  connected: false,
}

/** A server without the plugin: its groups come from its sessions alone. */
const homeServer: DemoServer = {
  name: "Home server",
  home: "/home/alex",
  groups: [],
  sessions: [
    { title: "Back up the photo library", group: "Chores", ago: "2d" },
    { title: "Update Home Assistant", ago: "5h", directory: "~" },
  ],
  plugin: false,
}

/** The first scene is the one `npm run demo` starts with. */
export const scenes: readonly Scene[] = [
  {
    id: "overview",
    title: "Overview",
    description: "Groups and subgroups, running, unread and waiting sessions, subagents: the README's screenshot",
    world,
    current: "Weekly dependency updates",
    collapsed: ["Acme Store/Mobile app", "Open source", "Research"],
    ungroupedCollapsed: true,
    expanded: ["Fix rounding in invoice totals"],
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
    id: "search",
    title: "Search",
    description: "Matches across groups, archived sessions and subagents included",
    world,
    current: "Weekly dependency updates",
    query: "test",
  },
  {
    id: "archive",
    title: "Archive",
    description: "Archived sessions and an archived group, shown where they belong",
    world,
    current: "Weekly dependency updates",
    collapsed: ["Open source", "Research"],
    ungroupedCollapsed: true,
    showArchived: true,
  },
  {
    id: "servers",
    title: "Servers",
    description: "A section for each server the app lists, each with its own groups",
    world: { ...world, servers: [devBox] },
    current: "Load-test the checkout API",
    collapsed: ["Acme Store/Checkout", "Acme Store/Mobile app", "Open source", "Research"],
    ungroupedCollapsed: true,
  },
  {
    id: "server-states",
    title: "Server states",
    description: "A server whose connection dropped, and one without the plugin",
    world: { ...world, servers: [devBox, oldLaptop, homeServer] },
    current: "Weekly dependency updates",
    collapsedServers: ["Alex's MacBook Pro", "Linux dev box"],
  },
]
