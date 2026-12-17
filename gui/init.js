// Session groups for OpenCode Desktop: a section of the left sidebar that keeps sessions in groups and subgroups,
// with each group's default folder and context, and the commands and session header button that go with it.

const plugin = require("@opencode/plugin");
const { createLiveWorld } = require("./state");
const { createDemoWorld } = require("./demo");
const { createActions } = require("./actions");
const { createGroupDialog } = require("./dialog");
const { createSidebar, createHeader } = require("./sidebar");
const demoScene = require("./demo-scene");

const GROUP = "Session groups";

module.exports = plugin.defineWindow((ctx) => {
    const Sessions = ctx.GetService("Sessions");
    const Layout = ctx.GetService("Layout");
    const Toast = ctx.GetService("Toast");
    const changed = /** @type {ScriptSignal<[]>} */ (ctx.CreateSignal());
    const notify = () => changed.Fire();

    // `npm run demo` names a scene here, and the sidebar shows made-up sessions for screenshots; see AGENTS.md.
    const world = demoScene ? createDemoWorld(ctx, demoScene, notify) : createLiveWorld(ctx, notify);
    const openGroupDialog = createGroupDialog(ctx, { Dialog: ctx.GetService("Dialog"), Workspace: ctx.GetService("Workspace") });
    const actions = createActions(world, {
        Toast,
        Dialog: ctx.GetService("Dialog"),
        Tabs: ctx.GetService("Tabs"),
        Composer: ctx.GetService("Composer"),
        openGroupDialog,
    });
    const sidebar = createSidebar(ctx, { world, actions, changed });
    const header = createHeader(ctx, { actions, changed });

    // Opening a session reads it, as the app clears its own unread marks.
    world.CurrentChanged.Connect(() => {
        const current = world.current();
        const server = current && actions.forServer(current.server);
        if (current && server) server.clearMark(current.id);
    });

    ctx.AddSlot({ id: "groups", at: "sidebar.section", render: (view) => sidebar.render(view) });
    ctx.AddSlot({ id: "header-group", at: "session.header", render: (view, props) => header.render(view, props) });

    /**
     * The session this window shows when it's a root session, with its server's actions. Reading the signal's version
     * makes a command's `enabled` follow the sidebar's data.
     */
    function root() {
        changed.Version();
        const routed = Sessions.Routed();
        return routed ? header.find(routed.id) : undefined;
    }

    ctx.AddCommand({
        id: "move",
        title: "Move session to group…",
        description: "Or type /group Work/Client",
        group: GROUP,
        section: "session",
        keywords: "group organize sort",
        slash: { name: "group", arguments: true },
        enabled: () => !!root(),
        run: (input) => {
            const found = root();
            if (found) void found.server.moveWithPicker(found.id, input);
        },
    });

    ctx.AddCommand({
        id: "file-away",
        title: "File session away…",
        description: "Move it to a group and archive it",
        group: GROUP,
        section: "session",
        keywords: "group archive",
        enabled: () => !!root(),
        run: () => {
            const found = root();
            if (found) void found.server.fileAway(found.id);
        },
    });

    ctx.AddCommand({
        id: "remove",
        title: "Remove session from group",
        group: GROUP,
        section: "session",
        keywords: "group ungroup",
        enabled: () => {
            const found = root();
            const entry = found && found.server.data.index.get(found.id);
            return !!(entry && entry.group);
        },
        run: () => {
            const found = root();
            if (found) void found.server.move(found.id, undefined);
        },
    });

    ctx.AddCommand({
        id: "new-group",
        title: "New session group…",
        group: GROUP,
        keywords: "group create",
        // On the current session's server, else on the app's own.
        run: () => {
            const server = actions.target();
            if (server) void server.newGroup();
        },
    });

    ctx.AddCommand({
        id: "show",
        title: "Search session groups",
        description: "Puts the keyboard in the sidebar's Session groups search",
        group: GROUP,
        section: "navigation",
        keywords: "group sidebar sessions find",
        run: () => {
            // A narrow window draws no sidebar sections, and the app lets no plugin open its sidebar.
            if (Layout.Narrow())
                return void Toast.Show({ title: "Session groups show in the sidebar of a wider window", variant: "default" });
            sidebar.focusSearch();
        },
    });

    const demo = world.demo;
    if (demo) {
        demo.Applied.Connect((query) => sidebar.setSearch(query));
        ctx.AddCommand({
            id: "demo-scene",
            title: "Show demo scene…",
            description: "Pick the scene shown again to reset it",
            group: GROUP,
            keywords: "demo screenshot scene",
            run: () => void demo.pick(),
        });
        demo.start();
    }
});
