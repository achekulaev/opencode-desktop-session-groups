import { createMemo } from "solid-js"
import type { SessionInfo } from "@opencode/client"
import { createKeyed, type Context, type SessionRef } from "@opencode/plugin/gui"
import type { PanelData, ServerData, SessionKey } from "./data"
import { createGroupDialog } from "./dialog"
import {
  archivedBy,
  compareNames,
  contextChain,
  displayPath,
  errorMessage,
  isUnread,
  nameOf,
  normalizePath,
  parentOf,
  readGroup,
  rebase,
  resolveFolder,
  restoreChanges,
  withAncestors,
  within,
  type SessionEntry,
} from "./groups"
import { MISSING_MESSAGE } from "./settings"

const NEW_GROUP = "\u0000new"
const NO_GROUP = "\u0000none"

export const plural = (count: number, one: string, other: string) => `${count} ${count === 1 ? one : other}`

export type Actions = ReturnType<typeof createActions>
export type ServerActions = ReturnType<typeof createServerActions>

/** What every server's actions share. */
interface Shared {
  readonly ctx: Context
  readonly data: PanelData
  /** The panel lists more than one server. Reactive. */
  readonly multiple: () => boolean
  open(session: SessionKey): void
  fail(title: string, error: unknown): void
}

/** Group and session actions shared by the panel, the session header and the commands. Call it in setup. */
export function createActions(ctx: Context, data: PanelData) {
  const { prefs } = data
  /** The panel's one pinned tab. */
  const panelKey = `${ctx.id}:main`

  const fail = (title: string, error: unknown) =>
    void ctx.toast.show({ variant: "error", title, description: errorMessage(error) })

  // A session opened from the panel shows the panel too, so the user can keep browsing from there.
  let follow: SessionKey | undefined
  createKeyed(
    () => ctx.sessions.current(),
    (session) => {
      if (session.id !== follow?.id || session.server.id !== follow.server) return
      follow = undefined
      if (ctx.layout.state(panelKey, session) !== "visible") ctx.layout.open(panelKey, session)
    },
  )

  function open(session: SessionKey) {
    if (data.demo) return data.demo.open(session)
    if (!ctx.servers.get(session.server)) return fail("Could not open the session", "The app doesn't list its server.")
    const current = ctx.sessions.current()
    const other = current && (current.id !== session.id || current.server.id !== session.server)
    follow = other && ctx.layout.state(panelKey, current) === "visible" ? session : undefined
    ctx.tabs.open({ server: session.server, id: session.id }, { focus: true })
  }

  const cache = new WeakMap<ServerData, ServerActions>()
  const shared: Shared = { ctx, data, multiple: () => servers().length > 1, open, fail }

  /** Every listed server's actions, the app's own server first. Reactive. */
  const all = createMemo(() =>
    data.servers().map((server) => {
      let actions = cache.get(server)
      if (!actions) cache.set(server, (actions = createServerActions(shared, server)))
      return actions
    }),
  )

  /**
   * The servers the panel shows: the app's own, and every other one that's connected or has loaded its sessions in
   * this window, so a short disconnect doesn't change the panel's layout. Reactive.
   */
  const servers = createMemo(() =>
    all().filter(
      ({ data }) => data.builtin || data.connected() || data.index.state.status === "ready",
    ),
  )

  /** The actions of the server the session is on. Reactive. */
  const forSession = (session: SessionRef) => all().find((server) => server.id === session.server.id)

  // Opening a session reads it, as the app clears its own unread marks.
  createKeyed(
    () => ctx.sessions.current()?.visit,
    () => {
      const session = ctx.sessions.current()
      if (session) forSession(session)?.clearMark(session.id)
    },
  )

  /** The app's synced copy of a session; undefined until the app has loaded it. */
  const synced = (session: SessionRef) =>
    session.server.data.session.get(session.id) as SessionInfo | undefined

  return {
    panelKey,
    servers,
    /** The panel shows a section for each server: more than one is connected. Reactive. */
    multiple: shared.multiple,
    forSession,
    /** Sessions the panel shows as unread, on every server. See `ServerActions.unreadCount`. Reactive. */
    unreadCount: createMemo(() => all().reduce((sum, server) => sum + server.unreadCount(), 0)),
    /** At least one session is working on any server, other than waiting for an answer. Reactive. */
    anyWorking: () => all().some((server) => server.anyWorking()),
    /** Starts loading every listed server's sessions, each once it's connected. */
    ensure: () => void Promise.all(all().map((server) => server.data.index.ensure())),
    /** Loads every server's sessions, subagents and groups again. */
    refresh() {
      for (const { data } of all()) {
        data.index.refresh()
        data.subagents.refresh()
        data.settings.refresh()
      }
    },
    /** A subagent's session has no group of its own. */
    isRoot: (session: SessionRef) => !synced(session)?.parentID,
    /** The session's group, from the index once it has the session, else from the app's synced copy. Reactive. */
    groupOf(session: SessionRef) {
      const entry = forSession(session)?.data.index.get(session.id)
      return entry ? entry.group : readGroup(synced(session)?.metadata)
    },

    isServerCollapsed: (id: string) => prefs.value.collapsedServers.includes(id),
    toggleServerCollapsed(id: string) {
      prefs.update((draft) => {
        const at = draft.collapsedServers.indexOf(id)
        if (at >= 0) draft.collapsedServers.splice(at, 1)
        else draft.collapsedServers.push(id)
      })
    },

    showArchived: () => prefs.value.showArchived,
    toggleArchived() {
      prefs.update((draft) => {
        draft.showArchived = !draft.showArchived
      })
    },

    /** Shows the panel in the current session's side region. */
    showPanel() {
      const session = ctx.sessions.current()
      if (session) ctx.layout.open(panelKey, session)
    },
  }
}

/** One server's group and session actions. */
function createServerActions(shared: Shared, server: ServerData) {
  const { ctx, fail } = shared
  const { index, settings, writer } = server
  const prefs = server.prefs
  const showArchived = () => shared.data.prefs.value.showArchived

  /** Names the server in dialogs while the panel lists more than one. */
  const on = () => (shared.multiple() ? ` on ${server.name()}` : "")

  /** Every group: the ones the server keeps and the ones sessions are in, with their parents. Reactive. */
  const knownGroups = () =>
    [
      ...withAncestors([...settings.paths(), ...index.entries().flatMap((entry) => (entry.group ? [entry.group] : []))]),
    ].sort(compareNames)

  const inGroup = (path: string) => index.entries().filter((entry) => entry.group && within(entry.group, path))

  /** The group, or a parent group, is archived. Reactive. */
  const isGroupArchived = (path: string) => !!archivedBy(settings.archived(), path)

  const ready = () => Promise.all([index.ensure(), settings.ensure()])

  /** Without the plugin's server part, the server keeps no groups: say so, and how to install it. */
  const missing = () => {
    if (!settings.missing()) return false
    void ctx.toast.show({ variant: "error", title: `The plugin isn't installed${on()}`, description: MISSING_MESSAGE })
    return true
  }

  /** Keeps the group on the server, so it stays while it holds no session. */
  const remember = async (path: string) => {
    if (settings.missing() || settings.paths().includes(path)) return
    await settings.api().import([path])
  }

  /** Brings the group back from the archive, with the parent groups it's archived through, but none of its sessions. */
  const restore = async (path: string) => {
    if (settings.missing() || !isGroupArchived(path)) return
    await settings.api().archive(restoreChanges(settings.archived(), knownGroups(), path))
  }

  const expand = (path: string) => {
    const open = withAncestors([path])
    if (!prefs.collapsed().some((entry) => open.has(entry))) return
    prefs.update((draft) => {
      draft.collapsed = draft.collapsed.filter((entry) => !open.has(entry))
    })
  }

  const writeSessionGroup = async (sessionID: string, group: string | undefined) => {
    await writer.setGroup(sessionID, group)
    index.patch(sessionID, { group })
  }

  /** Runs one update per session, with a loading toast when there are many. */
  const forEachSession = async (ids: readonly string[], label: string, update: (id: string) => Promise<void>) => {
    const toast = ids.length > 5 ? ctx.toast.show({ variant: "loading", title: label, persistent: true }) : undefined
    const failures: unknown[] = []
    for (const id of ids) await update(id).catch((error: unknown) => void failures.push(error))
    toast?.dismiss()
    if (failures.length > 0) fail(`${plural(failures.length, "session", "sessions")} could not be updated`, failures[0])
  }

  const closeTab = (sessionID: string) => {
    const tab = ctx.tabs.list().find((item) => item.session?.id === sessionID && item.session.server.id === server.id)
    if (tab) ctx.tabs.close(tab.key)
  }

  const isMarkedUnread = (sessionID: string) => prefs.unread().includes(sessionID)

  const setMarked = (sessionID: string, marked: boolean) => {
    if (isMarkedUnread(sessionID) === marked) return
    prefs.update((draft) => {
      draft.unread = marked ? [...draft.unread, sessionID] : draft.unread.filter((id) => id !== sessionID)
    })
  }

  /** Clears our mark, and the app's own unread when the session finished since it was last viewed. */
  async function markRead(sessionID: string) {
    setMarked(sessionID, false)
    const entry = index.get(sessionID)
    if (!entry || !isUnread(entry) || entry.idle === undefined) return
    try {
      await writer.view(sessionID, entry.idle)
      index.patch(sessionID, { viewed: entry.idle })
    } catch (error) {
      fail("Could not mark the session as read", error)
    }
  }

  /** Where a new session in the group starts. Reactive once the settings have loaded. */
  const folderFor = (group: string | undefined) => {
    const home = settings.home()
    if (!home) return undefined
    return resolveFolder(settings.defaults(), group, home)
  }

  const groupDialog = createGroupDialog(ctx, {
    inherited: (parent) => folderFor(parent),
    contexts: (parent) => contextChain(settings.contexts(), parent),
    home: () => settings.home(),
    exists: (path) => knownGroups().includes(path),
    browsable: () => server.local(),
  })

  /** Saves the group's default folder and context; throws with the server's reason when either is not usable. */
  const saveGroup = async (path: string, directory: string | undefined, context: string | undefined) => {
    await settings.api().save(path, directory ?? null, context ?? null)
  }

  async function newGroup(parent?: string): Promise<string | undefined> {
    await ready()
    if (missing()) return undefined
    let created: string | undefined
    await groupDialog({
      title: `${parent ? `New subgroup in ${nameOf(parent)}` : "New group"}${on()}`,
      parent,
      name: "",
      directory: "",
      context: "",
      nested: true,
      submit: "Create",
      save: async ({ path, directory, context }) => {
        await saveGroup(path, directory, context)
        created = path
      },
    })
    if (created) expand(created)
    return created
  }

  async function editGroup(path: string) {
    await ready()
    if (missing()) return
    const parent = parentOf(path)
    await groupDialog({
      title: `Edit ${nameOf(path)}${on()}`,
      parent,
      name: nameOf(path),
      directory: settings.defaults().get(path) ?? "",
      context: settings.contexts().get(path) ?? "",
      nested: false,
      submit: "Save",
      current: path,
      save: async ({ path: target, directory, context }) => {
        if (target !== path) {
          if (knownGroups().includes(target)) {
            const merge = await ctx.dialogs.confirm({
              title: `Merge into ${nameOf(target)}?`,
              description: `A group named ${nameOf(target)} already exists here. Its sessions and the ones in ${nameOf(path)} will share it.`,
              confirm: "Merge",
            })
            if (!merge) throw new Error("")
          }
          await forEachSession(
            inGroup(path).map((entry) => entry.id),
            `Renaming ${nameOf(path)}…`,
            (id) => writeSessionGroup(id, rebase(index.get(id)?.group ?? path, path, target)),
          )
          await settings.api().rename(path, target)
          const moved = (entry: string) => (within(entry, path) ? rebase(entry, path, target) : entry)
          prefs.update((draft) => {
            draft.collapsed = [...new Set(draft.collapsed.map(moved))]
          })
        }
        await saveGroup(target, directory, context)
      },
    })
  }

  /** Asks for a group. Resolves its path, `null` for no group, or undefined when the user cancels. */
  async function pickGroup(options: { title: string; current?: string; allowNone: boolean }) {
    await ready()
    const value = await ctx.dialogs.select<string>({
      title: `${options.title}${on()}`,
      placeholder: "Search groups",
      current: options.current ?? (options.allowNone ? NO_GROUP : undefined),
      options: [
        { title: "New group…", value: NEW_GROUP },
        ...(options.allowNone ? [{ title: "No group", description: "List the session under Ungrouped", value: NO_GROUP }] : []),
        ...knownGroups().map((path) => ({
          title: displayPath(path),
          description: `${plural(inGroup(path).length, "session", "sessions")}${isGroupArchived(path) ? ", archived" : ""}`,
          value: path,
        })),
      ],
    })
    if (value === undefined) return undefined
    if (value === NO_GROUP) return null
    if (value === NEW_GROUP) return newGroup()
    return value
  }

  const open = (sessionID: string) => shared.open({ server: server.id, id: sessionID })

  /**
   * The model of the session you're in when it's on this server, else of this server's session used most recently.
   * Each server has its own providers, so another server's model may not exist here.
   */
  const lastModel = () => {
    const current = ctx.sessions.current()
    const composer = current?.server.id === server.id ? ctx.screen.current()?.composer.model() : undefined
    if (composer)
      return { providerID: composer.providerID, id: composer.modelID, ...(composer.variant ? { variant: composer.variant } : {}) }
    return index
      .entries()
      .filter((entry) => entry.model)
      .sort((a, b) => b.updated - a.updated)[0]?.model
  }

  /** Creates an empty session in the group, in the group's default folder, and opens it. */
  async function newSession(group: string | undefined) {
    await ready()
    if (missing()) return
    const folder = folderFor(group)
    if (!folder) return fail("Could not create the session", "The plugin's server part is not available.")
    try {
      const created = await writer.create({ directory: folder.directory, group, model: lastModel() })
      if (group) {
        await remember(group)
        await restore(group)
      }
      open(created)
      ctx.screen.current()?.composer.focus()
    } catch (error) {
      fail("Could not create the session", error)
    }
  }

  async function move(sessionID: string, group: string | undefined) {
    try {
      await writeSessionGroup(sessionID, group)
      if (group) {
        await remember(group)
        // A session that's still in use brings an archived group back.
        if (!index.get(sessionID)?.archived) await restore(group)
        expand(group)
      }
    } catch (error) {
      fail("Could not move the session", error)
    }
  }

  /** Moves the session to a typed path, such as `/group Work/Client`, or to a group the user picks. */
  async function moveWithPicker(sessionID: string, typed?: string) {
    const path = typed === undefined ? undefined : normalizePath(typed)
    if (path) return move(sessionID, path)
    await ready()
    const current = index.get(sessionID)?.group
    const picked = await pickGroup({ title: "Move session to group", current, allowNone: true })
    if (picked === undefined || picked === (current ?? null)) return
    await move(sessionID, picked ?? undefined)
  }

  async function renameSession(sessionID: string) {
    const current = index.get(sessionID)?.title ?? ""
    const input = await ctx.dialogs.prompt({ title: "Rename session", value: current, submit: "Rename" })
    const title = input?.trim()
    if (!title || title === current) return
    try {
      await writer.rename(sessionID, title)
      index.patch(sessionID, { title })
    } catch (error) {
      fail("Could not rename the session", error)
    }
  }

  /**
   * Deletes the session for good, with its subagent sessions. An empty one goes at once; any other after the user
   * confirms.
   */
  async function deleteSession(sessionID: string) {
    const entry = index.get(sessionID)
    // The server has the last word: a session can hold messages without a run, such as a shell command's.
    const empty = !!entry?.empty && !(await server.hasContent(sessionID).catch(() => true))
    if (!empty) {
      const ok = await ctx.dialogs.confirm({
        title: `Delete "${entry?.title ?? "this session"}"?`,
        description: "The session, its messages and its subagent sessions are deleted for good. This can't be undone.",
        confirm: "Delete session",
        danger: true,
      })
      if (!ok) return
    }
    try {
      await writer.remove(sessionID)
      closeTab(sessionID)
      index.remove(sessionID)
      setMarked(sessionID, false)
    } catch (error) {
      fail("Could not delete the session", error)
    }
  }

  /** Archives the session, or restores it, without telling the user when it fails. */
  const writeArchived = async (sessionID: string, archived: boolean) => {
    await writer.setArchived(sessionID, archived)
    index.patch(sessionID, { archived: archived ? Date.now() : undefined })
    // Archiving from the app closes the session's tab too.
    if (archived) closeTab(sessionID)
  }

  async function setArchived(sessionID: string, archived: boolean) {
    try {
      await writeArchived(sessionID, archived)
      // A restored session brings its archived group back.
      const group = index.get(sessionID)?.group
      if (!archived && group) await restore(group)
    } catch (error) {
      fail(archived ? "Could not archive the session" : "Could not restore the session", error)
    }
  }

  /** Moves the session into a group and archives it: it leaves the sidebar but stays in its group here. */
  async function fileAway(sessionID: string) {
    await ready()
    const current = index.get(sessionID)?.group
    const picked = await pickGroup({ title: "File session away in", current, allowNone: false })
    if (!picked) return
    try {
      if (picked !== current) await writeSessionGroup(sessionID, picked)
      await remember(picked)
    } catch (error) {
      return fail("Could not file the session away", error)
    }
    await setArchived(sessionID, true)
  }

  /**
   * Archives the group with its subgroups, and every session in them, after the user confirms. Not while a session
   * inside is running or waiting for an answer.
   */
  async function archiveGroup(path: string) {
    await ready()
    if (missing()) return
    const name = nameOf(path)
    const sessions = inGroup(path)
    const busy = sessions.filter((entry) => server.working().has(entry.id) || server.asking().has(entry.id))
    if (busy.length > 0) {
      const titles = busy.slice(0, 3).map((entry) => `“${entry.title}”`)
      const more = busy.length > titles.length ? `, and ${busy.length - titles.length} more` : ""
      void ctx.toast.show({
        variant: "error",
        title: `Can't archive ${name} yet`,
        description: `${plural(busy.length, "session", "sessions")} inside ${busy.length === 1 ? "is" : "are"} running: ${titles.join(", ")}${more}. Archive the group once ${busy.length === 1 ? "it finishes" : "they finish"}.`,
      })
      return
    }
    const live = sessions.filter((entry) => !entry.archived)
    if (live.length > 0) {
      const ok = await ctx.dialogs.confirm({
        title: `Archive ${name}${on()}?`,
        description: `The group, its subgroups and the ${plural(live.length, "session", "sessions")} inside are archived, and their tabs close. You can restore the group later, then restore each session you want back from its own menu.`,
        confirm: "Archive group",
      })
      if (!ok) return
    }
    await forEachSession(
      live.map((entry) => entry.id),
      `Archiving ${name}…`,
      (id) => writeArchived(id, true),
    )
    try {
      await settings.api().archive({ archive: [path], restore: [] })
    } catch (error) {
      fail("Could not archive the group", error)
    }
  }

  /** Brings the group back from the archive. Its sessions are restored one by one, from their own menus. */
  async function restoreGroup(path: string) {
    await ready()
    if (missing()) return
    try {
      await restore(path)
      expand(path)
    } catch (error) {
      fail("Could not restore the group", error)
    }
  }

  async function deleteGroup(path: string) {
    await ready()
    const affected = inGroup(path)
    const parent = parentOf(path)
    const ok = await ctx.dialogs.confirm({
      title: `Delete group ${nameOf(path)}${on()}?`,
      description:
        affected.length === 0
          ? "The group is empty."
          : `${plural(affected.length, "session", "sessions")} inside will move to ${parent ? nameOf(parent) : "Ungrouped"}. No session is deleted.`,
      confirm: "Delete group",
      danger: true,
    })
    if (!ok) return
    await forEachSession(
      affected.map((entry) => entry.id),
      `Deleting ${nameOf(path)}…`,
      (id) => writeSessionGroup(id, parent),
    )
    try {
      if (!settings.missing()) await settings.api().remove(path)
    } catch (error) {
      fail("Could not delete the group", error)
    }
    prefs.update((draft) => {
      draft.collapsed = draft.collapsed.filter((entry) => !within(entry, path))
    })
  }

  /** Finished since last viewed, or marked unread here. Reactive. */
  const unread = (entry: SessionEntry) => isUnread(entry) || isMarkedUnread(entry.id)

  return {
    id: server.id,
    data: server,
    name: server.name,
    knownGroups,
    isGroupArchived,
    folderFor,
    home: () => settings.home(),
    /**
     * Sessions the panel shows as unread: waiting for an answer, or unread and not working. Archived ones only while
     * archived ones are shown. Reactive.
     */
    unreadCount: () =>
      index
        .entries()
        .filter(
          (entry) =>
            (showArchived() || !entry.archived) &&
            (server.asking().has(entry.id) || (unread(entry) && !server.working().has(entry.id))),
        ).length,
    open,
    newSession,
    renameSession,
    deleteSession,
    move,
    moveWithPicker,
    setArchived,
    fileAway,
    newGroup,
    editGroup,
    archiveGroup,
    restoreGroup,
    deleteGroup,

    unread,
    /** The session, root or subagent, or one of its subagents is working. Reactive. */
    working: (sessionID: string) => server.working().has(sessionID),
    /** At least one session is working, other than waiting for an answer. Reactive. */
    anyWorking: () => [...server.working()].some((id) => !server.asking().has(id)),
    /** The session, root or subagent, or one of its subagents waits for an answer to a question. Reactive. */
    asking: (sessionID: string) => server.asking().has(sessionID),
    markUnread: (sessionID: string) => setMarked(sessionID, true),
    markRead,
    /** Clears the user's unread mark, as opening the session does. */
    clearMark: (sessionID: string) => setMarked(sessionID, false),

    isCollapsed: (key: string) => prefs.collapsed().includes(key),

    toggleCollapsed(key: string) {
      prefs.update((draft) => {
        const at = draft.collapsed.indexOf(key)
        if (at >= 0) draft.collapsed.splice(at, 1)
        else draft.collapsed.push(key)
      })
    },
  }
}
