import { createMemo } from "solid-js"
import type { SessionInfo } from "@opencode/client"
import { createKeyed, type Context, type SessionRef } from "@opencode/plugin/gui"
import type { PanelData } from "./data"
import { createGroupDialog } from "./dialog"
import {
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
  withAncestors,
  within,
  type SessionEntry,
} from "./groups"
import { builtinServer } from "./sessions"

const NEW_GROUP = "\u0000new"
const NO_GROUP = "\u0000none"

export const plural = (count: number, one: string, other: string) => `${count} ${count === 1 ? one : other}`

export type Actions = ReturnType<typeof createActions>

/** Group and session actions shared by the panel, the session header and the commands. Call it in setup. */
export function createActions(ctx: Context, data: PanelData) {
  const { index, settings, prefs, writer } = data
  /** The panel's one pinned tab. */
  const panelKey = `${ctx.id}:main`

  /** Every group: the ones the server keeps and the ones sessions are in, with their parents. Reactive. */
  const knownGroups = () =>
    [
      ...withAncestors([...settings.paths(), ...index.entries().flatMap((entry) => (entry.group ? [entry.group] : []))]),
    ].sort(compareNames)

  const inGroup = (path: string) => index.entries().filter((entry) => entry.group && within(entry.group, path))

  const fail = (title: string, error: unknown) =>
    void ctx.toast.show({ variant: "error", title, description: errorMessage(error) })

  const ready = () => Promise.all([index.ensure(), settings.ensure()])

  /** Keeps the group on the server, so it stays while it holds no session. */
  const remember = async (path: string) => {
    if (settings.paths().includes(path)) return
    await settings.api().import([path])
  }

  const expand = (path: string) => {
    const open = withAncestors([path])
    if (!prefs.value.collapsed.some((entry) => open.has(entry))) return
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
    const tab = ctx.tabs.list().find((item) => item.session?.id === sessionID)
    if (tab) ctx.tabs.close(tab.key)
  }

  // A session opened from the panel shows the panel too, so the user can keep browsing from there.
  let follow: string | undefined
  createKeyed(
    () => ctx.sessions.current(),
    (session) => {
      if (session.id !== follow) return
      follow = undefined
      if (ctx.layout.state(panelKey, session) !== "visible") ctx.layout.open(panelKey, session)
    },
  )

  const isMarkedUnread = (sessionID: string) => prefs.value.unread.includes(sessionID)

  const setMarked = (sessionID: string, marked: boolean) => {
    if (isMarkedUnread(sessionID) === marked) return
    prefs.update((draft) => {
      draft.unread = marked ? [...draft.unread, sessionID] : draft.unread.filter((id) => id !== sessionID)
    })
  }

  // Opening a session reads it, as the app clears its own unread marks.
  createKeyed(
    () => ctx.sessions.current()?.visit,
    () => {
      const session = ctx.sessions.current()
      if (session) setMarked(session.id, false)
    },
  )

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
  })

  /** Saves the group's default folder and context; throws with the server's reason when either is not usable. */
  const saveGroup = async (path: string, directory: string | undefined, context: string | undefined) => {
    await settings.api().save(path, directory ?? null, context ?? null)
  }

  async function newGroup(parent?: string): Promise<string | undefined> {
    await ready()
    let created: string | undefined
    await groupDialog({
      title: parent ? `New subgroup in ${nameOf(parent)}` : "New group",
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
    const parent = parentOf(path)
    await groupDialog({
      title: `Edit ${nameOf(path)}`,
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
      title: options.title,
      placeholder: "Search groups",
      current: options.current ?? (options.allowNone ? NO_GROUP : undefined),
      options: [
        { title: "New group…", value: NEW_GROUP },
        ...(options.allowNone ? [{ title: "No group", description: "List the session under Ungrouped", value: NO_GROUP }] : []),
        ...knownGroups().map((path) => ({
          title: displayPath(path),
          description: plural(inGroup(path).length, "session", "sessions"),
          value: path,
        })),
      ],
    })
    if (value === undefined) return undefined
    if (value === NO_GROUP) return null
    if (value === NEW_GROUP) return newGroup()
    return value
  }

  function open(sessionID: string) {
    if (data.demo) return data.demo.open(sessionID)
    const server = builtinServer(ctx)
    if (!server) return fail("Could not open the session", "The app's server is not available.")
    const current = ctx.sessions.current()
    follow = current && current.id !== sessionID && ctx.layout.state(panelKey, current) === "visible" ? sessionID : undefined
    ctx.tabs.open({ server: server.id, id: sessionID }, { focus: true })
  }

  /** The model of the session you're in, else of the session used most recently. */
  const lastModel = () => {
    const composer = ctx.screen.current()?.composer.model()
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
    const folder = folderFor(group)
    if (!folder) return fail("Could not create the session", "The plugin's server part is not available.")
    try {
      const created = await writer.create({ directory: folder.directory, group, model: lastModel() })
      if (group) await remember(group)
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

  /** Deletes the session for good, with its subagent sessions, after the user confirms. */
  async function deleteSession(sessionID: string) {
    const title = index.get(sessionID)?.title ?? "this session"
    const ok = await ctx.dialogs.confirm({
      title: `Delete "${title}"?`,
      description: "The session, its messages and its subagent sessions are deleted for good. This can't be undone.",
      confirm: "Delete session",
      danger: true,
    })
    if (!ok) return
    try {
      await writer.remove(sessionID)
      closeTab(sessionID)
      index.remove(sessionID)
      setMarked(sessionID, false)
    } catch (error) {
      fail("Could not delete the session", error)
    }
  }

  async function setArchived(sessionID: string, archived: boolean) {
    try {
      await writer.setArchived(sessionID, archived)
      index.patch(sessionID, { archived: archived ? Date.now() : undefined })
      // Archiving from the app closes the session's tab too.
      if (archived) closeTab(sessionID)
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

  async function deleteGroup(path: string) {
    await ready()
    const affected = inGroup(path)
    const parent = parentOf(path)
    const ok = await ctx.dialogs.confirm({
      title: `Delete group ${nameOf(path)}?`,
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
      await settings.api().remove(path)
    } catch (error) {
      fail("Could not delete the group", error)
    }
    prefs.update((draft) => {
      draft.collapsed = draft.collapsed.filter((entry) => !within(entry, path))
    })
  }

  /** The app's synced copy of a session; undefined until the app has loaded it. */
  const synced = (session: SessionRef) =>
    session.server.data.session.get(session.id) as SessionInfo | undefined

  return {
    panelKey,
    knownGroups,
    folderFor,
    /**
     * Sessions the panel shows as unread: waiting for an answer, or unread and not working. Archived ones only while
     * archived ones are shown. Reactive.
     */
    unreadCount: createMemo(
      () =>
        index
          .entries()
          .filter(
            (entry) =>
              (prefs.value.showArchived || !entry.archived) &&
              (data.asking().has(entry.id) ||
                ((isUnread(entry) || isMarkedUnread(entry.id)) && !data.working().has(entry.id))),
          ).length,
    ),
    home: () => settings.home(),
    /** A subagent's session has no group of its own. */
    isRoot: (session: SessionRef) => !synced(session)?.parentID,
    /** The session's group, from the index once it has the session, else from the app's synced copy. Reactive. */
    groupOf(session: SessionRef) {
      const entry = index.get(session.id)
      return entry ? entry.group : readGroup(synced(session)?.metadata)
    },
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
    deleteGroup,

    /** Finished since last viewed, or marked unread here. Reactive. */
    unread: (entry: SessionEntry) => isUnread(entry) || isMarkedUnread(entry.id),
    /** The session, root or subagent, or one of its subagents is working. Reactive. */
    working: (sessionID: string) => data.working().has(sessionID),
    /** At least one session is working, other than waiting for an answer. Reactive. */
    anyWorking: () => [...data.working()].some((id) => !data.asking().has(id)),
    /** The session, root or subagent, or one of its subagents waits for an answer to a question. Reactive. */
    asking: (sessionID: string) => data.asking().has(sessionID),
    markUnread: (sessionID: string) => setMarked(sessionID, true),
    markRead,

    isCollapsed: (key: string) => prefs.value.collapsed.includes(key),

    toggleCollapsed(key: string) {
      prefs.update((draft) => {
        const at = draft.collapsed.indexOf(key)
        if (at >= 0) draft.collapsed.splice(at, 1)
        else draft.collapsed.push(key)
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

