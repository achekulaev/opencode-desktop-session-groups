// A stand-in for the app's plugin host, so the tests can run the sidebar's code in Node: `@opencode/ui` nodes become
// plain objects, services answer from what each test gives them, and `task` runs on Node's timers.

const Module = require("node:module");
const path = require("node:path");

const GUI = path.join(__dirname, "..", "gui");

/** @param {string} type */
const node = (type) =>
    function (...args) {
        /** @type {Record<string, any>} */
        let props = {};
        /** @type {any[]} */
        let children = [];
        /** @type {any} */
        let content;
        if (type === "text" || type === "shimmer" || type === "icon" || type === "rich") content = args.shift();
        for (const arg of args) {
            if (Array.isArray(arg)) children = arg;
            // A single node, such as `ui.settingsRow`'s control.
            else if (arg && typeof arg === "object" && typeof arg.type === "string" && "props" in arg && "children" in arg) children = [arg];
            else if (arg && typeof arg === "object") props = Object.assign({}, props, arg);
        }
        for (const child of children) if (!child || typeof child !== "object" || !child.type) throw new Error(`${type}: a child isn't a node`);
        return { type, content, props, children };
    };

const ui = new Proxy(
    { hex: (/** @type {string} */ color) => color },
    { get: (target, name) => (name in target ? target[/** @type {"hex"} */ (name)] : node(String(name))) },
);

const resolve = Module._resolveFilename;
const stubs = { "@opencode/ui": "\0ui", "@opencode/plugin": "\0plugin" };
Module._resolveFilename = function (request, ...rest) {
    if (request in stubs) return stubs[/** @type {keyof typeof stubs} */ (request)];
    return resolve.call(this, request, ...rest);
};
for (const [id, exports] of [
    ["\0ui", ui],
    ["\0plugin", { contract: "1.21", defineWindow: (/** @type {any} */ setup) => ({ setup }) }],
]) {
    const module = new Module(String(id));
    module.exports = exports;
    module.loaded = true;
    require.cache[String(id)] = module;
}

/** @type {any} */ (globalThis).task = {
    spawn: (/** @type {Function} */ callback, /** @type {any[]} */ ...args) => {
        Promise.resolve().then(() => callback(...args));
        return {};
    },
    defer: (/** @type {Function} */ callback, /** @type {any[]} */ ...args) => {
        Promise.resolve().then(() => callback(...args));
        return {};
    },
    // Timers stay off, so a test ends when its work does; `flush` runs what's due.
    delay: (/** @type {number} */ seconds, /** @type {Function} */ callback, /** @type {any[]} */ ...args) => {
        const handle = { seconds, run: () => callback(...args), cancelled: false };
        pending.push(handle);
        return handle;
    },
    wait: () => Promise.resolve(0),
    cancel: (/** @type {any} */ handle) => {
        if (handle) handle.cancelled = true;
    },
};

/** @type {{ seconds: number, run: () => void, cancelled: boolean }[]} */
const pending = [];

/** Runs the delayed tasks shorter than `limit` seconds, and lets promises settle. @param {number} [limit] */
async function flush(limit = 1) {
    for (let round = 0; round < 20; round++) {
        await new Promise((done) => setImmediate(done));
        const due = pending.filter((handle) => !handle.cancelled && handle.seconds <= limit);
        if (due.length === 0) continue;
        for (const handle of due) pending.splice(pending.indexOf(handle), 1);
        due.forEach((handle) => handle.run());
    }
}

function signal() {
    /** @type {Function[]} */
    const listeners = [];
    let version = 0;
    return {
        Connect: (/** @type {Function} */ callback) => {
            listeners.push(callback);
            return { Disconnect() {} };
        },
        Once() {},
        Wait: () => Promise.resolve(),
        Fire: (/** @type {any[]} */ ...args) => {
            version++;
            listeners.slice().forEach((callback) => callback(...args));
        },
        Version: () => version,
    };
}

function editor(initial = "") {
    let text = initial;
    let focused = false;
    const Changed = signal();
    const FocusChanged = signal();
    // As the app's, the version follows focus as well as the text.
    /** @param {boolean} next */
    const focus = (next) => {
        if (focused === next) return;
        focused = next;
        FocusChanged.Fire(next);
    };
    return {
        Text: () => text,
        SetText: (/** @type {string} */ next) => {
            text = next;
            Changed.Fire(next);
        },
        Version: () => Changed.Version() + FocusChanged.Version(),
        Focus: () => focus(true),
        Blur: () => focus(false),
        SelectAll() {},
        Focused: () => focused,
        Changed,
        Submitted: signal(),
        FocusChanged,
        KeyPressed: signal(),
    };
}

/**
 * Loads `gui/init.js` against a stand-in host and runs its setup.
 * @param {{ demo?: string | null, services?: Record<string, any> }} options
 */
function load(options) {
    for (const key of Object.keys(require.cache)) if (key.startsWith(GUI)) delete require.cache[key];
    const scene = new Module(path.join(GUI, "demo-scene.js"));
    scene.exports = options.demo || null;
    scene.loaded = true;
    require.cache[path.join(GUI, "demo-scene.js")] = scene;

    /** @type {any[]} */
    const slots = [];
    /** @type {any[]} */
    const commands = [];
    /** @type {any[]} */
    const dialogs = [];
    /** @type {any[]} */
    const toasts = [];
    /** @type {any[]} */
    const pages = [];
    /** @type {string[]} */
    const openedSettings = [];
    const store = new Map();
    /** @type {Record<string, any>} */
    const services = Object.assign(
        {
            Toast: {
                Show: (/** @type {any} */ spec) => {
                    toasts.push(spec);
                    return { Dismiss() {}, Update() {} };
                },
            },
            Dialog: {
                Open() {},
                Close() {},
                IsOpen: () => false,
                ConfirmAsync: async () => true,
                PromptAsync: async () => null,
                SelectAsync: async () => null,
            },
            Tabs: { List: () => [], Open: () => "tab", Close() {} },
            Composer: { Model: () => null, Focus() {} },
            Menu: { OpenAsync: async () => null },
            App: { Locale: () => "en", Version: "2.6.7" },
            Workspace: { PickDirectoryAsync: async () => null },
            Layout: { Narrow: () => false, Focus() {}, OpenSettings: (/** @type {string} */ page) => openedSettings.push(page) },
            Sessions: { Routed: () => null, RoutedChanged: signal(), Get: () => null },
            Servers: { List: () => [], Changed: signal(), Current: () => "local" },
            Server: { OnEvent: () => signal(), EncodeUri: encodeURIComponent },
            Store: {
                Value: (/** @type {string} */ name, /** @type {any} */ initial) => {
                    const Changed = signal();
                    return {
                        Get: () => (store.has(name) ? store.get(name) : initial),
                        Set: (/** @type {any} */ value) => {
                            store.set(name, JSON.parse(JSON.stringify(value)));
                            Changed.Fire(value);
                        },
                        Version: () => Changed.Version(),
                        Changed,
                    };
                },
            },
        },
        options.services,
    );
    const ctx = {
        id: "session-groups",
        CreateSignal: signal,
        CreateEditor: editor,
        GetService: (/** @type {string} */ name) => {
            if (!services[name]) throw new Error(`No ${name} service in the test host`);
            return services[name];
        },
        AddSlot: (/** @type {any} */ spec) => slots.push(spec),
        AddCommand: (/** @type {any} */ spec) => commands.push(spec),
        AddDialog: (/** @type {any} */ spec) => dialogs.push(spec),
        AddSettingsPage: (/** @type {any} */ spec) => pages.push(spec),
    };
    require(path.join(GUI, "init.js")).setup(ctx);

    // As the app's, a memo builds its subtree again only when its version changes.
    /** @type {Map<string, { version: any, node: any }>} */
    const memos = new Map();
    const view = {
        dark: false,
        reducedMotion: false,
        Memo: (/** @type {string} */ key, /** @type {any} */ version, /** @type {() => any} */ build) => {
            const kept = memos.get(key);
            if (kept && kept.version === version) return kept.node;
            const node = build();
            memos.set(key, { version, node });
            return node;
        },
    };

    /** Draws the sidebar section: its rows, each drawn, and the nodes around them. */
    function section() {
        const root = slots.find((slot) => slot.at === "sidebar.section").render(view, {});
        const list = find(root, (item) => item.type === "virtualList");
        if (!list) throw new Error("The section has no list");
        const rows = [];
        for (let at = 0; at < list.props.count; at++) rows.push(list.props.renderRow(at));
        return { root, list, rows };
    }

    /** Draws Settings › Session groups. */
    const settingsPage = () => pages.find((page) => page.id === "session-groups").render(view, {});

    return { ctx, services, slots, commands, dialogs, toasts, store, view, section, pages, openedSettings, settingsPage };
}

/** The first node under `root`, itself included, that `test` accepts. @param {any} root @param {(node: any) => boolean} test @returns {any} */
function find(root, test) {
    if (!root || typeof root !== "object") return undefined;
    if (test(root)) return root;
    for (const child of root.children || []) {
        const found = find(child, test);
        if (found) return found;
    }
    return undefined;
}

/** Every text a node shows, in order, but an image's: it's read by its label. @param {any} root @returns {string[]} */
function texts(root) {
    if (!root || typeof root !== "object") return [];
    if (root.props && root.props.role === "img") return [];
    if (root.type === "rich") return [root.content.map((/** @type {any} */ item) => (item && typeof item === "object" ? item.text : item || "")).join("")];
    const own = root.type === "text" || root.type === "shimmer" ? [String(root.content)] : [];
    return own.concat(...(root.children || []).map(texts));
}

module.exports = { load, find, texts, flush, signal };
