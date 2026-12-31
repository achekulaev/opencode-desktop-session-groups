// Settings › Session groups: a switch for all the agent tools and one for each, on each server the sidebar lists. Each
// server's part keeps what's picked there, and its agents don't see a tool that's off. See
// .decisions/agent-tool-settings.md.

const ui = require("@opencode/ui");
const groups = require("./groups");
const { AGENT_TOOLS } = require("./tools");

/** The page's id, for `Layout.OpenSettings`. */
const PAGE_ID = "session-groups";

/** The switch for all the tools, as settings search lists it. */
/** @type {{ readonly title: string, readonly description: string }} */
const ALL_TOOLS = Object.freeze({ title: "All tools", description: "Turns all the agent tools on or off at once." });

// As the app's own settings pages draw a note under a card, and a row that only holds words.
const NOTE = Object.freeze({ size: 12, weight: "regular", lineHeight: 16, color: "text-faint", wrap: true });
const MUTED = Object.freeze({ size: 13, weight: "regular", lineHeight: 20, color: "text-muted", wrap: true });

/**
 * The search id of a tool's row: the app's own server's rows are the ones settings search reveals.
 * @param {import("./state").ServerData} server @param {string} name
 */
const rowId = (server, name) => (server.builtin ? `sg-tool-${name}` : `sg-tool-${server.key}-${name}`);

/**
 * Adds the page.
 * @param {WindowContext} ctx
 * @param {{ world: import("./state").World, changed: ScriptSignal<[]>, Toast: ToastService }} env
 */
function createSettingsPage(ctx, env) {
    const { world, changed, Toast } = env;

    /** @param {import("./state").ServerData} server @param {string} name @param {boolean} enabled */
    async function flip(server, name, enabled) {
        try {
            await server.tools.set(name, enabled);
        } catch (error) {
            Toast.Show({
                variant: "error",
                title: `Could not turn ${name} ${enabled ? "on" : "off"}${world.servers().length > 1 ? ` on ${server.name()}` : ""}`,
                description: groups.errorMessage(error),
            });
        }
    }

    /** @param {import("./state").ServerData} server @param {boolean} enabled */
    async function flipAll(server, enabled) {
        try {
            await server.tools.setAll(enabled);
        } catch (error) {
            Toast.Show({
                variant: "error",
                title: `Could not turn the agent tools ${enabled ? "on" : "off"}${world.servers().length > 1 ? ` on ${server.name()}` : ""}`,
                description: groups.errorMessage(error),
            });
        }
    }

    /** @param {string} key @param {string} words @param {boolean} [failed] */
    const wordsRow = (key, words, failed) =>
        ui.row({ key, w: "full", py: 20 }, [ui.text(words, failed ? Object.assign({}, MUTED, { color: "status-danger" }) : MUTED, failed ? { role: "alert" } : {})]);

    /** One server's tools, or why they can't be shown. @param {import("./state").ServerData} server */
    function rows(server) {
        const key = server.key;
        if (!server.connected()) return [wordsRow(`sg-tools-${key}-offline`, "Not connected. Its tools show once the app connects to it.")];
        if (server.settings.missing())
            return [
                wordsRow(
                    `sg-tools-${key}-missing`,
                    "The plugin isn’t installed on this server, so its agents have none of these tools. Install it there with opencode plugin add opencode-desktop-session-groups@latest.",
                ),
            ];
        const status = server.tools.status();
        if (status === "old")
            return [wordsRow(`sg-tools-${key}-old`, "This server runs an older Session groups, which can’t turn its tools off. Update it there to choose them here.")];
        if (status === "error")
            return [
                ui.settingsRow(
                    { id: `sg-tools-${key}-error`, title: "Could not load the tools", description: server.tools.error() || "" },
                    ui.button({ key: `sg-tools-${key}-retry`, text: "Try again", size: "small", variant: "neutral", onPress: () => server.tools.refresh() }),
                ),
            ];
        const list = server.tools.list();
        if (status !== "ready") return [wordsRow(`sg-tools-${key}-loading`, "Loading…")];
        if (list.length === 0) return [wordsRow(`sg-tools-${key}-none`, "This server adds no tools.")];
        // Off, it keeps every tool from agents, and each tool's switch keeps its place for when it's back on.
        const all = server.tools.allOn();
        const allRow = ui.settingsRow(
            {
                id: rowId(server, "all"),
                title: ALL_TOOLS.title,
                description: all
                    ? "Agents can use the tools turned on below. Turn this off to keep all of them from agents."
                    : "Agents have none of the tools below. Each keeps its own switch for when you turn this back on.",
            },
            ui.switch({
                key: `${rowId(server, "all")}-switch`,
                label: ALL_TOOLS.title,
                checked: all,
                onChange: (/** @type {UiEvent} */ event) => void flipAll(server, !!(event && event.checked)),
            }),
        );
        return [allRow].concat(
            list.map((tool) =>
                ui.settingsRow(
                    { id: rowId(server, tool.name), title: tool.title, description: `${tool.description} Agents call it ${tool.name}.` },
                    ui.switch({
                        key: `${rowId(server, tool.name)}-switch`,
                        label: tool.title,
                        checked: tool.enabled,
                        disabled: !all,
                        onChange: (/** @type {UiEvent} */ event) => void flip(server, tool.name, !!(event && event.checked)),
                    }),
                ),
            ),
        );
    }

    function page() {
        const servers = world.servers();
        const several = servers.length > 1;
        const lists = servers.map((server) =>
            ui.settingsList({ key: `sg-tools-${server.key}`, title: several ? `Agent tools on ${server.name()}` : "Agent tools" }, rows(server)),
        );
        const note = ui.text(
            "Agents don’t see a tool that’s off, from their next step on, even in a reply under way. The sidebar can still do all of this.",
            NOTE,
            { key: "sg-tools-note" },
        );
        // The note sits under the last card, as the app's own notes do.
        const last = lists.pop();
        return ui.col({ key: "sg-settings-page", w: "full", gap: 32 }, lists.concat([ui.col({ key: "sg-tools-end", w: "full", gap: 16 }, last ? [last, note] : [note])]));
    }

    ctx.AddSettingsPage({
        id: PAGE_ID,
        title: "Session groups",
        description: "What agents can do with the sidebar’s session groups.",
        icon: "folder",
        entries: [
            { id: "sg-tool-all", title: ALL_TOOLS.title, description: ALL_TOOLS.description, keywords: "all agent tools session groups on off" },
            ...AGENT_TOOLS.map((tool) => ({
                id: `sg-tool-${tool.name}`,
                title: tool.title,
                description: tool.description,
                keywords: `${tool.name} agent tools session groups`,
            })),
        ],
        render: (view) => {
            for (const server of world.servers()) server.tools.ensure();
            return view.Memo("sg-settings", `${changed.Version()}:${view.dark}`, page);
        },
    });
}

module.exports = { createSettingsPage, PAGE_ID };
