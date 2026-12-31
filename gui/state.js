// What the sidebar shows, from the app: the servers it lists, each with its sessions and groups, the session this
// window shows, and the saved prefs. The demo builds the same shape from made-up data, in `demo.js`.

const { createServer } = require("./server");
const { createStoredPrefs } = require("./prefs");

/**
 * @typedef {ReturnType<typeof createServer>} ServerData
 * @typedef {{ server: string, id: string }} SessionKey
 */

/**
 * @typedef {object} World
 * @property {import("./prefs").Prefs} prefs
 * @property {() => ServerData[]} servers The servers the sidebar shows, the app's own first.
 * @property {() => SessionKey | undefined} current The session this window shows.
 * @property {ScriptSignal<[]>} CurrentChanged Fires after `current` changes.
 * @property {(server: string, id: string) => boolean} open Opens the session's tab; false when it can't.
 * @property {import("./demo").DemoControls} [demo] Demo mode only.
 */

/** Server event types the sidebar follows, by prefix. */
const EVENTS = ["session.", "form.", "permission.", "experimental.job.", "rpc.session-groups.", "plugin."];

/** @param {Session | null | undefined} session @returns {SessionKey | undefined} */
const keyOf = (session) => (session ? { server: session.serverId, id: session.id } : undefined);

/**
 * The live world: every server the app lists, each loaded as soon as it's connected and kept current from its events.
 * @param {WindowContext} ctx
 * @param {() => void} notify
 * @returns {World}
 */
function createLiveWorld(ctx, notify) {
    const Server = ctx.GetService("Server");
    const Servers = ctx.GetService("Servers");
    const Sessions = ctx.GetService("Sessions");
    const Tabs = ctx.GetService("Tabs");
    const prefs = createStoredPrefs(ctx.GetService("Store"), notify);

    /** @type {Map<string, ServerData>} */
    const known = new Map();
    /** @type {ServerData[]} */
    let listed = [];

    function sync() {
        const infos = Servers.List();
        const keys = new Set(infos.map((info) => info.key));
        for (const key of Array.from(known.keys())) if (!keys.has(key)) known.delete(key);
        for (const info of infos) {
            let data = known.get(info.key);
            if (!data) {
                data = createServer({ Server, notify }, info.key);
                known.set(info.key, data);
                data.setInfo(info);
                void data.index.ensure();
                void data.settings.ensure();
            } else data.setInfo(info);
        }
        const all = Array.from(known.values());
        listed = all.filter((data) => data.builtin).concat(all.filter((data) => !data.builtin));
        notify();
    }

    Servers.Changed.Connect(sync);
    sync();

    for (const prefix of EVENTS)
        Server.OnEvent(prefix, { server: "*" }).Connect((event) => {
            const data = known.get(event.serverId);
            if (data) data.onEvent(event.type, event.data);
        });

    const CurrentChanged = /** @type {ScriptSignal<[]>} */ (ctx.CreateSignal());
    let current = keyOf(Sessions.Routed());
    // Desktop 2.6.4 passes the signal a session without its serverId, so read the routed session again.
    Sessions.RoutedChanged.Connect(() => {
        const next = keyOf(Sessions.Routed());
        if (next && current && next.server === current.server && next.id === current.id) return;
        current = next;
        CurrentChanged.Fire();
        notify();
    });

    return {
        prefs,
        // The app's own server, and every other one that's connected or has loaded its sessions in this window, so a
        // short disconnect doesn't change the sidebar's layout.
        servers: () => listed.filter((data) => data.builtin || data.connected() || data.index.status() === "ready"),
        current: () => current,
        CurrentChanged,
        open: (server, id) => !!Tabs.Open({ server, sessionId: id, focus: true }),
    };
}

module.exports = { createLiveWorld };
