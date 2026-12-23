// Whether a newer version of the plugin is out for a server, and installing it there. OpenCode's own plugin API does
// the work, as `opencode plugin check` and `opencode plugin update` do: the server says how the plugin is installed,
// asks npm whether a newer version is out for that install, and installs it. See .decisions/plugin-updates.md.

const PACKAGE = "opencode-desktop-session-groups";
/** The plugin's id in the server's list of plugins. */
const PLUGIN_ID = "session-groups";
/** How often each server is asked again, in seconds. OpenCode itself checks once a day. */
const CHECK_EVERY = 6 * 3600;
/** What's new in each version. */
const RELEASES_URL = "https://github.com/achekulaev/opencode-desktop-session-groups/releases";
/** How to have the plugin update itself. */
const UPDATES_URL = "https://github.com/achekulaev/opencode-desktop-session-groups#updates";

/**
 * How the plugin is installed on a server, as far as updates go.
 * @typedef {object} PluginStatus
 * @property {string} target The package as the server's config names it, such as `opencode-desktop-session-groups@latest`.
 * @property {string | undefined} version The version installed.
 * @property {boolean} outdated A newer version is out for the target.
 * @property {boolean} updating The server is installing it now.
 * @property {string | undefined} latest The newer version, when the target follows npm's latest.
 */

/**
 * What follows the package's name in a target: `""` for the bare name, `"@latest"`, `"@0.10.1"`. Undefined for a target
 * that isn't the package from npm, such as a Git repository.
 * @param {string} target
 */
function specOf(target) {
    if (!target.startsWith(PACKAGE)) return undefined;
    const rest = target.slice(PACKAGE.length);
    return rest === "" || rest.startsWith("@") ? rest : undefined;
}

/**
 * The plugin's entry in a server's list of plugins, when it's installed as a package. A local copy, as while
 * developing it, gets no updates.
 * @param {any} list
 * @returns {{ target: string, version?: string, outdated?: boolean, updating?: boolean } | undefined}
 */
function packageOf(list) {
    const ours = (Array.isArray(list) ? list : []).filter((item) => {
        if (!item || !item.source) return false;
        if (item.id === PLUGIN_ID) return true;
        return item.source.type === "package" && typeof item.source.target === "string" && specOf(item.source.target) !== undefined;
    });
    if (ours.some((item) => item.source.type !== "package")) return undefined;
    const found = ours.find((item) => typeof item.source.target === "string");
    return found && found.source;
}

/** The update's key in the prefs, so the ⋮ button's dot shows once for each new version. @param {PluginStatus} status */
const updateKey = (status) => status.latest || `${status.version || ""}+`;

/**
 * @typedef {object} PluginEnv
 * @property {(method: HttpMethod, path: string, body?: any) => Promise<any>} request Throws with the server's reason.
 * @property {(method: string, input: Record<string, any>) => Promise<any>} rpc The plugin's server part there.
 * @property {() => boolean} connected
 * @property {() => void} notify
 */

/**
 * The plugin's install on one server: checked once it's connected, every few hours after, and when its plugins
 * change.
 * @param {PluginEnv} env
 */
function createPluginStatus(env) {
    /** @type {PluginStatus | undefined} */
    let status;
    let loaded = false;
    /** The check that starts once the one running ends, which every caller until then waits for. @type {Promise<void> | undefined} */
    let queued;
    let last = Promise.resolve();
    /** This window asked the server to install the update, and it hasn't answered yet. */
    let installing = false;

    /** The newer version npm has, from the plugin's server part, which can reach npm. */
    async function latestVersion() {
        try {
            const answer = await env.rpc("latest", {});
            return answer && typeof answer.version === "string" ? answer.version : undefined;
        } catch (_) {
            // An older server part without the method, or npm out of reach: the menu names no version.
            return undefined;
        }
    }

    async function checkOnce() {
        if (!env.connected()) return;
        try {
            const listed = await env.request("GET", "/api/plugin");
            let found = packageOf(listed && listed.data);
            // The server may know already, from its own check when it started.
            if (found && !found.outdated && !found.updating) {
                const checked = await env.request("POST", "/api/plugin/check", { target: found.target });
                found = packageOf(checked && checked.data) || found;
            }
            const spec = found && specOf(found.target);
            const latest = found && found.outdated && (spec === "" || spec === "@latest") ? await latestVersion() : undefined;
            status = found
                ? {
                      target: found.target,
                      version: found.version,
                      outdated: found.outdated === true,
                      updating: found.updating === true || installing,
                      latest: latest && latest !== found.version ? latest : undefined,
                  }
                : undefined;
            loaded = true;
            env.notify();
        } catch (_) {
            // A server without the plugin API, or out of reach: no update shows, and the next check asks again.
        }
    }

    /** Asks the server again. Resolves once a check that started after the call ends. @returns {Promise<void>} */
    function check() {
        if (queued) return queued;
        const run = last.then(() => {
            queued = undefined;
            return checkOnce();
        });
        queued = run;
        last = run;
        return run;
    }

    function schedule() {
        task.delay(CHECK_EVERY, () => {
            task.spawn(check);
            schedule();
        });
    }
    schedule();

    return {
        /** What the last check found; undefined while the plugin isn't installed there as a package. */
        status: () => status,
        /** The server answered a check at least once. */
        loaded: () => loaded,
        check,
        /**
         * Installs the newer version, and reads back what's installed. Resolves the version installed; throws with the
         * server's reason.
         * @returns {Promise<string | undefined>}
         */
        async update() {
            const current = status;
            if (!current || installing) return undefined;
            installing = true;
            status = Object.assign({}, current, { updating: true });
            env.notify();
            try {
                await env.request("POST", "/api/plugin/update", { targets: [current.target] });
            } catch (error) {
                installing = false;
                status = Object.assign({}, status || current, { updating: false });
                env.notify();
                throw error;
            }
            installing = false;
            await check();
            return status && status.version;
        },
    };
}

/**
 * Says the plugin was updated, with a way to what's new, and for a bare name how to have it update itself.
 * @param {ToastService} Toast
 * @param {{ version: string | undefined, target: string, where?: string }} update
 */
function showUpdated(Toast, update) {
    const bare = specOf(update.target) === "";
    /** @type {ToastAction[]} */
    const buttons = [{ label: "What's new", openUrl: RELEASES_URL }];
    if (bare) buttons.push({ label: "Updates in the README", openUrl: UPDATES_URL, variant: "secondary" });
    Toast.Show(
        Object.assign(
            {
                variant: /** @type {ToastVariant} */ ("success"),
                title: `Updated Session groups${update.where ? ` on ${update.where}` : ""}${update.version ? ` to ${update.version}` : ""}`,
                duration: 20,
                actions: buttons,
            },
            bare ? { description: "To have it update itself from now on, add it again with @latest." } : {},
        ),
    );
}

module.exports = { PACKAGE, RELEASES_URL, UPDATES_URL, specOf, packageOf, updateKey, createPluginStatus, showUpdated };
