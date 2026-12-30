// Group and session actions shared by the sidebar, the session header and the commands.

const groups = require("./groups");
const { MISSING_MESSAGE } = require("./server");
const { serverPrefs } = require("./prefs");
const { updateKey, showUpdated } = require("./updates");

const NEW_GROUP = "\u0000new";
const NO_GROUP = "\u0000none";
/** How long an update of the plugin on the app's own server may take to show its new version, in milliseconds. */
const PENDING_FOR = 30 * 60000;

/**
 * @typedef {ReturnType<typeof import("./server").createServer>} ServerData
 * @typedef {import("./groups").SessionEntry} SessionEntry
 */

/**
 * What archiving a group's confirmation says of the sessions inside that still run: up to three by name, and that they
 * stop. Empty when none run.
 * @param {SessionEntry[]} busy
 */
function stopping(busy) {
    if (busy.length === 0) return "";
    const titles = busy.slice(0, 3).map((entry) => `“${entry.title}”`);
    const rest = busy.length - titles.length;
    const named =
        rest > 0 ? `${titles.join(", ")} and ${rest} more` : titles.length === 1 ? titles[0] : `${titles.slice(0, -1).join(", ")} and ${titles[titles.length - 1]}`;
    return busy.length === 1
        ? ` ${named} is still running: it stops, with its subagents and background work.`
        : ` ${named} are still running: they stop, with their subagents and background work.`;
}

/**
 * What every server's actions share.
 * @typedef {object} Shared
 * @property {ToastService} Toast
 * @property {DialogService} Dialog
 * @property {TabsService} Tabs
 * @property {ComposerService} Composer
 * @property {(options: import("./dialog").GroupDialogOptions, context: import("./dialog").GroupDialogContext) => Promise<void>} openGroupDialog
 * @property {import("./prefs").Prefs} prefs
 * @property {() => boolean} multiple The sidebar lists more than one server.
 * @property {(server: string, id: string) => boolean} open Opens a session's tab; false when it can't.
 * @property {() => ({ server: string, id: string } | undefined)} current The session this window shows.
 */

/**
 * One server's group and session actions.
 * @param {Shared} shared
 * @param {ServerData} server
 * @param {import("./prefs").ServerPrefs} prefs
 */
function createServerActions(shared, server, prefs) {
    const { Toast, Dialog, Tabs } = shared;
    const { index, settings, writer } = server;

    /** @param {string} title @param {unknown} error */
    const fail = (title, error) => void Toast.Show({ variant: "error", title, description: groups.errorMessage(error) });

    /** Names the server in dialogs while the sidebar lists more than one. */
    const on = () => (shared.multiple() ? ` on ${server.name()}` : "");

    /** Every group: the ones the server keeps and the ones sessions are in, with their parents. */
    function knownGroups() {
        /** @type {string[]} */
        const named = settings.paths().slice();
        for (const entry of index.entries()) if (entry.group) named.push(entry.group);
        return Array.from(groups.withAncestors(named)).sort(groups.compareNames);
    }

    /** @param {string} path */
    const inGroup = (path) => index.entries().filter((entry) => !!entry.group && groups.within(entry.group, path));

    /** The group, or a parent group, is archived. @param {string} path */
    const isGroupArchived = (path) => !!groups.archivedBy(settings.archived(), path);

    /** The user pinned the group: it's listed before the groups next to it that aren't. @param {string} path */
    const isPinned = (path) => prefs.pinned().includes(path);

    /** The order every list of groups is in, on every server. */
    const sort = () => shared.prefs.get().groupSort;

    /** The groups in `parent`, or at the top level when undefined, in their manual order. @param {string | undefined} parent */
    const siblingsIn = (parent) =>
        groups.arrangeList(
            knownGroups().filter((path) => groups.parentOf(path) === parent),
            prefs.arranged(),
            sort(),
            isPinned,
        );

    /** The session runs, waits for an answer or has background work running. @param {SessionEntry} entry */
    const goingOn = (entry) => server.working(entry.id) || server.asking(entry.id) || server.background(entry.id);

    /** What archiving or deleting the session's confirmation says goes on in it. @param {SessionEntry} entry */
    function goingOnText(entry) {
        const name = `“${entry.title}”`;
        if (server.asking(entry.id)) return `${name} is waiting for your answer.`;
        if (server.working(entry.id)) return `${name} is still running.`;
        return `${name} still has background work running.`;
    }

    /** The server's sessions and groups have loaded, so the groups it has are known. */
    const loaded = () => index.status() === "ready" && settings.loaded();

    /**
     * The first time a manual order is picked, it starts as the list shows the groups under `from`, the sort picked
     * until then, with their pins. After that it keeps the order the user made. A server that hasn't loaded yet starts
     * once it has, with its groups in name order (`arrangeNew`).
     * @param {import("./groups").GroupSort} from
     */
    function takeOrder(from) {
        if (prefs.arranged().length > 0 || !loaded()) return;
        const sessions = index.entries().filter((entry) => !entry.archived);
        const arranged = groups.flatPaths(groups.buildTree(knownGroups(), sessions, { sort: from, active: goingOn, pinned: isPinned }).roots);
        if (arranged.length > 0)
            prefs.update((draft) => {
                draft.arranged = arranged;
            });
    }

    let arranging = false;

    /**
     * In a manual order, gives each group that has no place in it yet one: at the top of its list or the bottom, as the
     * order says, in name order. The list shows them there until then, so nothing moves. That's a group made in the
     * section, by another app or an agent, or while another sort was picked.
     * @param {string[]} known
     */
    function arrangeNew(known) {
        if (arranging || !groups.isManual(sort()) || !loaded()) return;
        const saved = new Set(prefs.arranged());
        if (known.every((path) => saved.has(path))) return;
        // The list calls this as it builds its rows, so the prefs change once it's done.
        arranging = true;
        task.defer(() => {
            arranging = false;
            const picked = sort();
            if (!groups.isManual(picked) || !loaded()) return;
            const kept = new Set(prefs.arranged());
            const fresh = knownGroups().filter((path) => !kept.has(path));
            if (fresh.length === 0) return;
            prefs.update((draft) => {
                draft.arranged = picked === "manual-top" ? fresh.concat(draft.arranged) : draft.arranged.concat(fresh);
            });
        });
    }

    /**
     * Drops the group `from` onto the group `to` in its own list, or onto Ungrouped when `to` is undefined, in a manual
     * order. Dropped beside a group in another list, it stays where it is.
     * @param {string} from @param {string | undefined} to @param {string | undefined} placement
     */
    function reorderGroup(from, to, placement) {
        if (!groups.isManual(sort())) return;
        const parent = groups.parentOf(from);
        if (to === undefined ? parent !== undefined : groups.parentOf(to) !== parent) return;
        const next = groups.moveGroup(siblingsIn(parent), from, to, placement, isPinned);
        if (next)
            prefs.update((draft) => {
                draft.arranged = groups.withSiblings(draft.arranged, parent, next);
            });
    }

    const ready = () => Promise.all([index.ensure(), settings.ensure()]);

    /** Without the plugin's server part, the server keeps no groups: say so, and how to install it. */
    function missing() {
        if (!settings.missing()) return false;
        Toast.Show({ variant: "error", title: `The plugin isn't installed${on()}`, description: MISSING_MESSAGE });
        return true;
    }

    /** Keeps the group on the server, so it stays while it holds no session. @param {string} path */
    async function remember(path) {
        if (settings.missing() || settings.paths().includes(path)) return;
        await settings.api.import([path]);
    }

    /** Brings the group back from the archive, with the parent groups it's archived through, but none of its sessions. @param {string} path */
    async function restore(path) {
        if (settings.missing() || !isGroupArchived(path)) return;
        await settings.api.archive(groups.restoreChanges(settings.archived(), knownGroups(), path));
    }

    /** @param {string} path */
    function expand(path) {
        const open = groups.withAncestors([path]);
        if (!prefs.collapsed().some((entry) => open.has(entry))) return;
        prefs.update((draft) => {
            draft.collapsed = draft.collapsed.filter((entry) => !open.has(entry));
        });
    }

    /** Opens the session's group and the groups above it, or Ungrouped, so its row shows. @param {string} id */
    function expandTo(id) {
        const entry = index.get(id);
        if (entry) expand(entry.group || groups.UNGROUPED);
    }

    /** @param {string} id @param {string | undefined} group */
    async function writeSessionGroup(id, group) {
        await writer.setGroup(id, group);
        index.patch(id, { group });
    }

    /**
     * Runs one update per session, with a loading toast when there are many.
     * @param {string[]} ids
     * @param {string} label
     * @param {(id: string) => Promise<void>} update
     */
    async function forEachSession(ids, label, update) {
        const toast = ids.length > 5 ? Toast.Show({ variant: "loading", title: label, persistent: true }) : undefined;
        /** @type {unknown[]} */
        const failures = [];
        for (const id of ids)
            try {
                await update(id);
            } catch (error) {
                failures.push(error);
            }
        if (toast) toast.Dismiss();
        if (failures.length > 0) fail(`${groups.plural(failures.length, "session", "sessions")} could not be updated`, failures[0]);
    }

    /** @param {string} id */
    function closeTab(id) {
        const tab = Tabs.List().find((item) => item.sessionId === id && item.server === server.key);
        if (tab) Tabs.Close(tab.id);
    }

    /** @param {string} id */
    const isMarkedUnread = (id) => prefs.unread().includes(id);

    /** @param {string} id @param {boolean} marked */
    function setMarked(id, marked) {
        if (isMarkedUnread(id) === marked) return;
        prefs.update((draft) => {
            draft.unread = marked ? draft.unread.concat([id]) : draft.unread.filter((item) => item !== id);
        });
    }

    /** Clears our mark, and the app's own unread when the session finished since it was last viewed. @param {string} id */
    async function markRead(id) {
        setMarked(id, false);
        const entry = index.get(id);
        if (!entry || !groups.isUnread(entry) || entry.idle === undefined) return;
        try {
            await writer.view(id, entry.idle);
            index.patch(id, { viewed: entry.idle });
        } catch (error) {
            fail("Could not mark the session as read", error);
        }
    }

    /** Where a new session in the group starts, once the settings have loaded. @param {string | undefined} group */
    function folderFor(group) {
        const home = settings.home();
        if (!home) return undefined;
        return groups.resolveFolder(settings.defaults(), group, home);
    }

    /** @type {import("./dialog").GroupDialogContext} */
    const dialogContext = {
        inherited: (parent) => folderFor(parent),
        contexts: (parent) => groups.contextChain(settings.contexts(), parent),
        home: () => settings.home(),
        exists: (path) => knownGroups().includes(path),
        browsable: () => server.local(),
    };

    /** Saves the group's default folder and context; throws with the server's reason when either is not usable. */
    async function saveGroup(/** @type {string} */ path, /** @type {string | undefined} */ directory, /** @type {string | undefined} */ context) {
        await settings.api.save(path, directory === undefined ? null : directory, context === undefined ? null : context);
    }

    /** @param {string} [parent] @returns {Promise<string | undefined>} */
    async function newGroup(parent) {
        await ready();
        if (missing()) return undefined;
        /** @type {string | undefined} */
        let created;
        await shared.openGroupDialog(
            {
                title: `${parent ? `New subgroup in ${groups.nameOf(parent)}` : "New group"}${on()}`,
                parent,
                name: "",
                directory: "",
                context: "",
                nested: true,
                submit: "Create",
                save: async ({ path, directory, context }) => {
                    await saveGroup(path, directory, context);
                    created = path;
                },
            },
            dialogContext,
        );
        if (created) expand(created);
        return created;
    }

    /** @param {string} path */
    async function editGroup(path) {
        await ready();
        if (missing()) return;
        await shared.openGroupDialog(
            {
                title: `Edit ${groups.nameOf(path)}${on()}`,
                parent: groups.parentOf(path),
                name: groups.nameOf(path),
                directory: settings.defaults().get(path) || "",
                context: settings.contexts().get(path) || "",
                nested: false,
                submit: "Save",
                current: path,
                save: async ({ path: target, directory, context }) => {
                    if (target !== path) {
                        if (knownGroups().includes(target)) {
                            const merge = await Dialog.ConfirmAsync({
                                title: `Merge into ${groups.nameOf(target)}?`,
                                body: `A group named ${groups.nameOf(target)} already exists here. Its sessions and the ones in ${groups.nameOf(path)} will share it.`,
                                confirmLabel: "Merge",
                            });
                            if (!merge) throw new Error("");
                        }
                        await forEachSession(
                            inGroup(path).map((entry) => entry.id),
                            `Renaming ${groups.nameOf(path)}…`,
                            (id) => {
                                const entry = index.get(id);
                                return writeSessionGroup(id, groups.rebase((entry && entry.group) || path, path, target));
                            },
                        );
                        await settings.api.rename(path, target);
                        /** @param {string} entry */
                        const moved = (entry) => (groups.within(entry, path) ? groups.rebase(entry, path, target) : entry);
                        prefs.update((draft) => {
                            draft.collapsed = Array.from(new Set(draft.collapsed.map(moved)));
                            draft.pinned = Array.from(new Set(draft.pinned.map(moved)));
                            draft.arranged = Array.from(new Set(draft.arranged.map(moved)));
                        });
                    }
                    await saveGroup(target, directory, context);
                },
            },
            dialogContext,
        );
    }

    /**
     * Asks for a group. Resolves its path, `null` for no group, or undefined when the user cancels.
     * @param {{ title: string, current?: string }} options
     * @returns {Promise<string | null | undefined>}
     */
    async function pickGroup(options) {
        await ready();
        /** @type {DialogSelectOption[]} */
        const choices = [
            { label: "New group…", value: NEW_GROUP },
            { label: "No group", description: "List the session under Ungrouped", value: NO_GROUP },
        ];
        for (const path of knownGroups())
            choices.push({
                label: groups.displayPath(path),
                description: `${groups.plural(inGroup(path).length, "session", "sessions")}${isGroupArchived(path) ? ", archived" : ""}`,
                value: path,
            });
        const value = await Dialog.SelectAsync({
            title: `${options.title}${on()}`,
            placeholder: "Search groups",
            value: options.current || NO_GROUP,
            options: choices,
        });
        if (value === null || value === undefined) return undefined;
        if (value === NO_GROUP) return null;
        if (value === NEW_GROUP) return newGroup();
        return value;
    }

    /** @param {string} id */
    function open(id) {
        if (!shared.open(server.key, id)) fail("Could not open the session", "The app doesn't list its server.");
    }

    /**
     * The model of the session you're in when it's on this server, else of this server's session used most recently.
     * Each server has its own providers, so another server's model may not exist here.
     */
    function lastModel() {
        const current = shared.current();
        const composer = current && current.server === server.key ? shared.Composer.Model() : null;
        if (composer)
            return Object.assign({ providerID: composer.providerId, id: composer.modelId }, composer.variant ? { variant: composer.variant } : {});
        const used = index
            .entries()
            .filter((entry) => entry.model)
            .sort((a, b) => b.updated - a.updated)[0];
        return used ? used.model : undefined;
    }

    /** Creates an empty session in the group, in the group's default folder, and opens it. @param {string | undefined} group */
    async function newSession(group) {
        await ready();
        if (missing()) return;
        const folder = folderFor(group);
        if (!folder) return fail("Could not create the session", "The plugin's server part is not available.");
        try {
            const created = await writer.create({ directory: folder.directory, group, model: lastModel() });
            if (group) {
                await remember(group);
                await restore(group);
                expand(group);
            }
            open(created);
            task.delay(0.15, () => shared.Composer.Focus());
        } catch (error) {
            fail("Could not create the session", error);
        }
    }

    /** @param {string} id @param {string | undefined} group */
    async function move(id, group) {
        try {
            await writeSessionGroup(id, group);
            if (group) {
                await remember(group);
                const entry = index.get(id);
                // A session that's still in use brings an archived group back.
                if (!(entry && entry.archived)) await restore(group);
                expand(group);
            }
        } catch (error) {
            fail("Could not move the session", error);
        }
    }

    /** Moves the session to a typed path, such as `/group Work/Client`, or to a group the user picks. @param {string} id @param {string} [typed] */
    async function moveWithPicker(id, typed) {
        const path = typed === undefined ? undefined : groups.normalizePath(typed);
        if (path) return move(id, path);
        await ready();
        const entry = index.get(id);
        const current = entry && entry.group;
        const picked = await pickGroup({ title: "Move session to group", current });
        if (picked === undefined || picked === (current || null)) return;
        await move(id, picked || undefined);
    }

    /** @param {string} id */
    async function renameSession(id) {
        const entry = index.get(id);
        const current = (entry && entry.title) || "";
        const input = await Dialog.PromptAsync({ title: "Rename session", initial: current, confirmLabel: "Rename" });
        const title = input && input.trim();
        if (!title || title === current) return;
        try {
            await writer.rename(id, title);
            index.patch(id, { title });
        } catch (error) {
            fail("Could not rename the session", error);
        }
    }

    /**
     * Deletes the session for good, with its subagent sessions. An empty one with nothing going on goes at once; any
     * other after the user confirms. Deleting stops what it runs, and the confirmation says so while it runs.
     * @param {string} id
     */
    async function deleteSession(id) {
        const entry = index.get(id);
        const busy = !!entry && goingOn(entry);
        // The server has the last word: a session can hold messages without a run, such as a shell command's.
        let empty = !busy && !!(entry && entry.empty);
        if (empty)
            try {
                empty = !(await server.hasContent(id));
            } catch (_) {
                empty = false;
            }
        if (!empty) {
            const ok = await Dialog.ConfirmAsync({
                title: `Delete "${(entry && entry.title) || "this session"}"?`,
                body: `${entry && busy ? `${goingOnText(entry)} Deleting it stops everything it runs. ` : ""}The session, its messages and its subagent sessions are deleted for good. This can't be undone.`,
                confirmLabel: busy ? "Stop and delete" : "Delete session",
                destructive: true,
            });
            if (!ok) return;
        }
        try {
            await writer.remove(id);
            closeTab(id);
            index.remove(id);
            setMarked(id, false);
        } catch (error) {
            fail("Could not delete the session", error);
        }
    }

    /** Archives the session, or restores it, without telling the user when it fails. @param {string} id @param {boolean} archived */
    async function writeArchived(id, archived) {
        await writer.setArchived(id, archived);
        index.patch(id, { archived: archived ? Date.now() : undefined });
        // Archiving from the app closes the session's tab too.
        if (archived) closeTab(id);
    }

    /** @param {string} id @param {boolean} archived */
    async function setArchived(id, archived) {
        try {
            await writeArchived(id, archived);
            const entry = index.get(id);
            // A restored session brings its archived group back.
            if (!archived && entry && entry.group) await restore(entry.group);
        } catch (error) {
            fail(archived ? "Could not archive the session" : "Could not restore the session", error);
        }
    }

    /**
     * Archives the session. While it runs, waits for an answer or has background work running, the user confirms
     * first: archiving stops all of it, as every archived session's work stops (`stopArchived` in `server.js`).
     * @param {string} id
     */
    async function archiveSession(id) {
        const entry = index.get(id);
        if (entry && goingOn(entry)) {
            const ok = await Dialog.ConfirmAsync({
                title: `Archive session "${entry.title}"?`,
                body: `${goingOnText(entry)} Archiving it stops everything it runs: its agent, its subagents and their background work. You can restore the session later, from the Archive view.`,
                confirmLabel: "Stop and archive",
            });
            if (!ok) return;
        }
        await setArchived(id, true);
    }

    /**
     * Archives the group with its subgroups, and every session in them, after the user confirms. Sessions inside that
     * run, wait for an answer or have background work stop, as every archived session does; the confirmation names them.
     * @param {string} path
     */
    async function archiveGroup(path) {
        await ready();
        if (missing()) return;
        const name = groups.nameOf(path);
        const live = inGroup(path).filter((entry) => !entry.archived);
        if (live.length > 0) {
            const busy = live.filter(goingOn);
            const ok = await Dialog.ConfirmAsync({
                title: `Archive ${name}${on()}?`,
                body: `The group, its subgroups and the ${groups.plural(live.length, "session", "sessions")} inside are archived, and their tabs close.${stopping(busy)} You can restore the group later, then restore each session you want back from its own menu.`,
                confirmLabel: busy.length > 0 ? "Stop and archive" : "Archive group",
            });
            if (!ok) return;
        }
        await forEachSession(
            live.map((entry) => entry.id),
            `Archiving ${name}…`,
            (id) => writeArchived(id, true),
        );
        try {
            await settings.api.archive({ archive: [path], restore: [] });
        } catch (error) {
            fail("Could not archive the group", error);
        }
    }

    /** Brings the group back from the archive. Its sessions are restored one by one, from their own menus. @param {string} path */
    async function restoreGroup(path) {
        await ready();
        if (missing()) return;
        try {
            await restore(path);
            expand(path);
        } catch (error) {
            fail("Could not restore the group", error);
        }
    }

    /** @param {string} path */
    async function deleteGroup(path) {
        await ready();
        const affected = inGroup(path);
        const parent = groups.parentOf(path);
        const ok = await Dialog.ConfirmAsync({
            title: `Delete group ${groups.nameOf(path)}${on()}?`,
            body:
                affected.length === 0
                    ? "The group is empty."
                    : `${groups.plural(affected.length, "session", "sessions")} inside will move to ${parent ? groups.nameOf(parent) : "Ungrouped"}. No session is deleted.`,
            confirmLabel: "Delete group",
            destructive: true,
        });
        if (!ok) return;
        await forEachSession(
            affected.map((entry) => entry.id),
            `Deleting ${groups.nameOf(path)}…`,
            (id) => writeSessionGroup(id, parent),
        );
        try {
            if (!settings.missing()) await settings.api.remove(path);
        } catch (error) {
            fail("Could not delete the group", error);
        }
        prefs.update((draft) => {
            draft.collapsed = draft.collapsed.filter((entry) => !groups.within(entry, path));
            draft.pinned = draft.pinned.filter((entry) => !groups.within(entry, path));
            draft.arranged = draft.arranged.filter((entry) => !groups.within(entry, path));
        });
    }

    /** Finished since last viewed, or marked unread here. @param {SessionEntry} entry */
    const unread = (entry) => groups.isUnread(entry) || isMarkedUnread(entry.id);

    /** A newer version of the plugin is out for this server, or it's installing it now. */
    function pluginUpdate() {
        const status = server.plugin.status();
        return status && (status.outdated || status.updating) ? status : undefined;
    }

    /**
     * Installs the newer version of the plugin on this server. On the app's own server the plugin loads again once
     * it's in, and this copy may be gone by then, so the copy that loads says it's done (`settleUpdate`).
     */
    async function updatePlugin() {
        const status = server.plugin.status();
        if (!status || !status.outdated || status.updating) return;
        const where = server.builtin ? "" : server.name();
        if (server.builtin)
            shared.prefs.update((draft) => {
                draft.pendingUpdate = { from: status.version || "", at: Date.now() };
            });
        const toast = Toast.Show({ variant: "loading", title: `Updating Session groups${where ? ` on ${where}` : ""}…`, persistent: true });
        try {
            const version = await server.plugin.update();
            if (!server.builtin) showUpdated(Toast, { version, target: status.target, where });
        } catch (error) {
            if (server.builtin)
                shared.prefs.update((draft) => {
                    draft.pendingUpdate = null;
                });
            fail(`Could not update Session groups${where ? ` on ${where}` : ""}`, error);
        } finally {
            toast.Dismiss();
        }
    }

    return {
        key: server.key,
        data: server,
        name: server.name,
        knownGroups,
        isGroupArchived,
        folderFor,
        home: () => settings.home(),
        /** Sessions the active list shows as unread: waiting for an answer, or unread and not working. Archived ones show in their own view. */
        unreadCount: () =>
            index
                .entries()
                .filter(
                    (entry) => !entry.archived && (server.asking(entry.id) || (unread(entry) && !server.working(entry.id))),
                ).length,
        open,
        newSession,
        renameSession,
        deleteSession,
        move,
        moveWithPicker,
        setArchived,
        archiveSession,
        /** The session runs, waits for an answer or has background work: archiving or deleting it asks first. @param {string} id */
        goingOn: (id) => server.working(id) || server.asking(id) || server.background(id),
        expandTo,
        newGroup,
        editGroup,
        archiveGroup,
        restoreGroup,
        deleteGroup,
        unread,
        pluginUpdate,
        updatePlugin,
        /** @param {string} id */
        working: (id) => server.working(id),
        /** @param {string} id */
        asking: (id) => server.asking(id),
        /** Background work, such as a shell command, runs in the session or a subagent under it. @param {string} id */
        background: (id) => server.background(id),
        /** The session's own background jobs that list under it, newest first. @param {string} id */
        jobsOf: (id) => server.jobsOf(id),
        /** Stops a background job, such as a shell command. @param {string} id */
        async stopJob(id) {
            try {
                await writer.stopJob(id);
            } catch (error) {
                fail("Could not stop the command", error);
            }
        },
        /** At least one session is working, other than waiting for an answer. */
        anyWorking: () => index.entries().some((entry) => server.working(entry.id) && !server.asking(entry.id)),
        /** @param {string} id */
        markUnread: (id) => setMarked(id, true),
        markRead,
        /** Clears the user's unread mark, as opening the session does. @param {string} id */
        clearMark: (id) => setMarked(id, false),
        /** @param {string} key */
        isCollapsed: (key) => prefs.collapsed().includes(key),
        /** @param {string} key */
        toggleCollapsed(key) {
            prefs.update((draft) => {
                const at = draft.collapsed.indexOf(key);
                if (at >= 0) draft.collapsed.splice(at, 1);
                else draft.collapsed.push(key);
            });
        },
        /** The user pinned the group: it's listed before the groups next to it that aren't. @param {string} path */
        isPinned,
        /** @param {string} path */
        togglePinned(path) {
            // In a manual order, a group pinned goes last among the pinned ones, and unpinned first among the others
            // (the user's choice, 2026-12-29).
            const parent = groups.parentOf(path);
            const next = groups.isManual(sort()) ? groups.pinMove(siblingsIn(parent), path, isPinned) : undefined;
            prefs.update((draft) => {
                const at = draft.pinned.indexOf(path);
                if (at >= 0) draft.pinned.splice(at, 1);
                else draft.pinned.push(path);
                if (next) draft.arranged = groups.withSiblings(draft.arranged, parent, next);
            });
        },
        /** Group paths in the order the user dragged them into, for the manual orders. */
        arranged: () => prefs.arranged(),
        takeOrder,
        arrangeNew,
        reorderGroup,
    };
}

/**
 * Every shown server's actions, and what the sidebar, the session header and the commands share across servers.
 * @param {import("./state").World} world
 * @param {Omit<Shared, "prefs" | "multiple" | "open" | "current">} services
 */
function createActions(world, services) {
    const { prefs } = world;
    /** @type {Map<string, { data: ServerData, actions: ServerActions }>} */
    const cache = new Map();

    /** @type {Shared} */
    const shared = Object.assign({}, services, {
        prefs,
        multiple: () => world.servers().length > 1,
        open: world.open,
        current: world.current,
    });

    /** Every shown server's actions, the app's own server first. @returns {ServerActions[]} */
    function list() {
        return world.servers().map((data) => {
            let cached = cache.get(data.key);
            if (!cached || cached.data !== data) {
                cached = { data, actions: createServerActions(shared, data, serverPrefs(prefs, data.key, data.builtin)) };
                cache.set(data.key, cached);
            }
            return cached.actions;
        });
    }

    /** @param {string} key */
    const forServer = (key) => list().find((server) => server.key === key);

    /** The app's own server's actions. */
    const own = () => list().find((server) => server.data.builtin);

    /** A newer version of the plugin is out for the app's own server, and its install isn't under way. */
    function ownUpdate() {
        const server = own();
        const status = server && server.pluginUpdate();
        return status && !status.updating ? status : undefined;
    }

    return {
        list,
        forServer,
        own,
        multiple: shared.multiple,
        /** A newer version of the plugin is out for the app's own server, and the ⋮ menu hasn't shown it yet. */
        updateUnseen() {
            const status = ownUpdate();
            return !!status && prefs.get().seenUpdate !== updateKey(status);
        },
        /** The ⋮ menu opens, showing the update: the dot on its button goes until a newer version is out. */
        seeUpdate() {
            const status = ownUpdate();
            if (!status || prefs.get().seenUpdate === updateKey(status)) return;
            const key = updateKey(status);
            prefs.update((draft) => {
                draft.seenUpdate = key;
            });
        },
        /**
         * Says the plugin was updated on the app's own server, once its new version shows. That can be in the copy that
         * loads after the update, as the one that started it may be gone by then. An update that didn't take is dropped.
         */
        settleUpdate() {
            const pending = prefs.get().pendingUpdate;
            if (!pending) return;
            const server = own();
            const status = server && server.data.plugin.status();
            const expired = Date.now() - pending.at > PENDING_FOR;
            if (!expired && (!server || !server.data.plugin.loaded() || (status && status.updating))) return;
            prefs.update((draft) => {
                draft.pendingUpdate = null;
            });
            if (!expired && status && status.version && status.version !== pending.from)
                showUpdated(services.Toast, { version: status.version, target: status.target });
        },
        /** The server the session is on, else the app's own: where a new group goes. */
        target() {
            const current = world.current();
            return (current && forServer(current.server)) || list()[0];
        },
        /** Loads every shown server's sessions, subagents and groups again. */
        refresh() {
            for (const server of list()) {
                server.data.index.refresh();
                server.data.subagents.refresh();
                server.data.settings.refresh();
            }
        },
        refreshing: () => list().some((server) => server.data.index.refreshing()),
        /** @param {string} key */
        isServerCollapsed: (key) => prefs.get().collapsedServers.includes(key),
        /** @param {string} key */
        toggleServerCollapsed(key) {
            prefs.update((draft) => {
                const at = draft.collapsedServers.indexOf(key);
                if (at >= 0) draft.collapsedServers.splice(at, 1);
                else draft.collapsedServers.push(key);
            });
        },
        showArchived: () => prefs.get().showArchived,
        toggleArchived() {
            prefs.update((draft) => {
                draft.showArchived = !draft.showArchived;
            });
        },
        showUnread: () => prefs.get().showUnread,
        toggleUnread() {
            prefs.update((draft) => {
                draft.showUnread = !draft.showUnread;
            });
        },
        /** How many minutes a session you read stays in the Unread group once you leave it. */
        unreadGrace: () => prefs.get().unreadGrace,
        /** @param {number} minutes One of `GRACE_MINUTES`. */
        setUnreadGrace(minutes) {
            prefs.update((draft) => {
                draft.unreadGrace = minutes;
            });
        },
        /** Spinners, sweeps and pulses each move in step with the others of their kind. */
        syncAnimations: () => prefs.get().syncAnimations,
        toggleSyncAnimations() {
            prefs.update((draft) => {
                draft.syncAnimations = !draft.syncAnimations;
            });
        },
        /** The order every list of groups is in, on every server. */
        groupSort: () => prefs.get().groupSort,
        /**
         * The first time a manual order is picked, each server's starts as its groups are listed now.
         * @param {import("./groups").GroupSort} sort One of `GROUP_SORTS`.
         */
        setGroupSort(sort) {
            const from = prefs.get().groupSort;
            if (groups.isManual(sort) && !groups.isManual(from)) for (const server of list()) server.takeOrder(from);
            prefs.update((draft) => {
                draft.groupSort = sort;
            });
        },
    };
}

/** @typedef {ReturnType<typeof createServerActions>} ServerActions */
/** @typedef {ReturnType<typeof createActions>} Actions */

module.exports = { createActions, createServerActions };
