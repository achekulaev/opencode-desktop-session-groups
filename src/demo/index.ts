import { batch, createMemo, createSignal } from "solid-js"
import { createStore, produce, reconcile } from "solid-js/store"
import { Command, type Context, type Mutable } from "@opencode/plugin/gui"
import type { DemoHooks, PanelData, SessionWriter } from "../data"
import { expandHome, parentOf, rebase, resolveFolder, within, type SessionEntry } from "../groups"
import { initialPrefs, UNGROUPED, type Prefs, type PrefsStore } from "../prefs"
import type { GroupDefinition } from "../rpc"
import type { SessionIndex } from "../sessions"
import type { GroupSettings } from "../settings"
import type { SubagentEntry, SubagentIndex } from "../subagents"
import { agoMs, type DemoSubagent, type Scene } from "./scene"
import { scenes } from "./scenes"

const HOUR = 3_600_000

/**
 * The panel's data in demo mode: the made-up sessions and groups of `scenes.ts`, kept in memory. Nothing the panel
 * does reaches the server or the saved prefs. The "Show demo scene…" command switches scenes.
 */
export function createDemoData(ctx: Context): PanelData {
  const [sessions, setSessions] = createStore<SessionIndex["state"]>({ byId: {}, status: "ready", refreshing: false })
  const [subs, setSubs] = createStore<{ byId: Record<string, SubagentEntry>; expanded: Record<string, boolean> }>({
    byId: {},
    expanded: {},
  })
  const [groups, setGroups] = createStore<{ list: GroupDefinition[]; home: string }>({ list: [], home: "" })
  const [prefsValue, setPrefsValue] = createSignal<Prefs>(initialPrefs)
  const [working, setWorking] = createSignal<ReadonlySet<string>>(new Set())
  const [asking, setAsking] = createSignal<ReadonlySet<string>>(new Set())
  const [current, setCurrent] = createSignal("")
  // Picking a scene again types its query again, also when it's the same text.
  const [query, setQuery] = createSignal("", { equals: false })
  let sceneID = ""
  let created = 0

  function apply(scene: Scene) {
    const now = Date.now()
    const { home } = scene.world
    const definitions: GroupDefinition[] = scene.world.groups.map((group) => ({
      path: group.path,
      ...(group.directory ? { directory: expandHome(group.directory, home) } : {}),
      ...(group.context ? { context: group.context } : {}),
    }))
    const defaults = new Map(definitions.flatMap((group) => (group.directory ? [[group.path, group.directory] as const] : [])))
    const ids = new Map<string, string>()
    const roots: Record<string, SessionEntry> = {}
    const children: Record<string, SubagentEntry> = {}
    const running = new Set<string>()
    const waiting = new Set<string>()
    let count = 0
    const idFor = (title: string) => {
      const id = `demo_${++count}`
      ids.set(title, id)
      return id
    }

    /** `line` is the sessions from the root down to the subagents' parent. */
    const addSubagents = (line: readonly string[], list: readonly DemoSubagent[], directory: string) => {
      for (const subagent of list) {
        const id = idFor(subagent.title)
        // Created in the order the scene lists them.
        children[id] = {
          id,
          parentID: line[line.length - 1]!,
          title: subagent.title,
          directory,
          created: count,
          updated: now - agoMs(subagent.ago),
        }
        // As in the app, a running subagent shows a spinner on every session above it. One waiting for an answer is
        // running too, and shows a question mark above it instead.
        if (subagent.running || subagent.asking) [...line, id].forEach((item) => running.add(item))
        if (subagent.asking) [...line, id].forEach((item) => waiting.add(item))
        addSubagents([...line, id], subagent.subagents ?? [], directory)
      }
    }

    for (const session of scene.world.sessions) {
      const id = idFor(session.title)
      const updated = now - agoMs(session.ago)
      const state = session.state ?? "read"
      const directory = session.directory
        ? expandHome(session.directory, home)
        : resolveFolder(defaults, session.group, home).directory
      // Unread: it went idle after you last viewed it. A running session was read before its run started.
      const busy = state === "running" || state === "asking"
      const idle = busy ? updated - HOUR : updated
      roots[id] = {
        id,
        title: session.title,
        directory,
        updated,
        idle,
        viewed: state === "unread" || state === "failed" ? undefined : idle,
        failed: state === "failed",
        archived: session.archived ? updated : undefined,
        group: session.group,
      }
      if (busy) running.add(id)
      if (state === "asking") waiting.add(id)
      addSubagents([id], session.subagents ?? [], directory)
    }

    const expanded = (scene.expanded ?? []).flatMap((title) => {
      const id = ids.get(title)
      return id ? [[id, true] as const] : []
    })
    sceneID = scene.id
    batch(() => {
      setSessions("byId", reconcile(roots))
      setSubs(reconcile({ byId: children, expanded: Object.fromEntries(expanded) }))
      setGroups({ list: definitions, home })
      setPrefsValue({
        ...initialPrefs,
        collapsed: [...(scene.collapsed ?? []), ...(scene.ungroupedCollapsed ? [UNGROUPED] : [])],
        showArchived: scene.showArchived ?? false,
      })
      setWorking(running)
      setAsking(waiting)
      setCurrent(ids.get(scene.current) ?? "")
      setQuery(scene.query ?? "")
    })
  }

  const index: SessionIndex = {
    state: sessions,
    entries: () => Object.values(sessions.byId),
    get: (id) => sessions.byId[id],
    patch(id, fields) {
      if (!sessions.byId[id]) return
      setSessions(produce((draft) => void (draft.byId[id] = { ...draft.byId[id]!, ...fields })))
    },
    remove: (id) => setSessions(produce((draft) => void delete draft.byId[id])),
    ensure: () => Promise.resolve(),
    refresh() {},
  }

  const byParent = createMemo(() => {
    const map = new Map<string, SubagentEntry[]>()
    for (const entry of Object.values(subs.byId)) map.set(entry.parentID, [...(map.get(entry.parentID) ?? []), entry])
    for (const list of map.values()) list.sort((a, b) => a.created - b.created)
    return map
  })

  const subagents: SubagentIndex = {
    get: (id) => subs.byId[id],
    entries: () => Object.values(subs.byId),
    childrenOf: (id) => byParent().get(id) ?? [],
    has: (id) => byParent().has(id),
    isExpanded: (id) => !!subs.expanded[id],
    ensure() {},
    async probe() {},
    toggle: (id) => setSubs("expanded", id, (open) => !open),
    async trace() {},
    async search() {},
    refresh() {},
  }

  const api: ReturnType<GroupSettings["api"]> = {
    list: async () => ({ groups: groups.list, home: groups.home }),
    async save(path, directory, context) {
      const group: GroupDefinition = {
        path,
        ...(directory?.trim() ? { directory: expandHome(directory.trim(), groups.home) } : {}),
        ...(context?.trim() ? { context: context.trim() } : {}),
      }
      setGroups("list", (list) => [...list.filter((item) => item.path !== path), group])
      return group
    },
    async rename(from, to) {
      setGroups("list", (list) => {
        const kept = list.filter((item) => !within(item.path, from))
        const moved = list
          .filter((item) => within(item.path, from))
          .map((item) => ({ ...item, path: rebase(item.path, from, to) }))
        // A group merged into an existing one keeps the existing one's settings.
        return [...kept, ...moved.filter((item) => !kept.some((other) => other.path === item.path))]
      })
    },
    async remove(path) {
      const parent = parentOf(path)
      setGroups("list", (list) => {
        const kept = list.filter((item) => !within(item.path, path))
        return parent && !kept.some((item) => item.path === parent) ? [...kept, { path: parent }] : kept
      })
    },
    async import(paths) {
      setGroups("list", (list) => [
        ...list,
        ...paths.filter((path) => !list.some((item) => item.path === path)).map((path) => ({ path })),
      ])
    },
    onChanged: () => () => {},
  }

  const settings: GroupSettings = {
    api: () => api,
    paths: () => groups.list.map((group) => group.path),
    defaults: createMemo(
      () => new Map(groups.list.flatMap((group) => (group.directory ? [[group.path, group.directory] as const] : []))),
    ),
    contexts: createMemo(
      () => new Map(groups.list.flatMap((group) => (group.context ? [[group.path, group.context] as const] : []))),
    ),
    home: () => groups.home,
    ensure: () => Promise.resolve(),
    refresh() {},
  }

  const prefs: PrefsStore = {
    get value() {
      return prefsValue()
    },
    ready: () => true,
    update(mutate) {
      const draft = structuredClone(prefsValue()) as Mutable<Prefs>
      mutate(draft)
      setPrefsValue(draft)
    },
    set: (next) => void setPrefsValue(next),
  }

  // The panel updates its own copy of a session after each change, so there's nothing else to keep.
  const done = async () => {}
  const writer: SessionWriter = {
    setGroup: done,
    rename: done,
    setArchived: done,
    view: done,
    remove: done,
    async create({ directory, group }) {
      const id = `demo_new_${++created}`
      setSessions("byId", id, { id, title: "Untitled session", directory, updated: Date.now(), group })
      return id
    },
  }

  const demo: DemoHooks = {
    current,
    query,
    // Opening a session reads it, as in the app.
    open(sessionID) {
      setCurrent(sessionID)
      const entry = sessions.byId[sessionID]
      if (entry?.idle !== undefined) index.patch(sessionID, { viewed: entry.idle })
      if (prefsValue().unread.includes(sessionID))
        prefs.update((draft) => {
          draft.unread = draft.unread.filter((id) => id !== sessionID)
        })
    },
  }

  ctx.add(Command, {
    id: "demo-scene",
    title: "Show demo scene…",
    description: "Pick the scene shown again to reset it",
    group: "Session groups",
    keywords: "demo screenshot scene",
    run: () => void pickScene(),
  })

  async function pickScene() {
    const id = await ctx.dialogs.select({
      title: "Show demo scene",
      current: sceneID,
      options: scenes.map((scene) => ({ title: scene.title, description: scene.description, value: scene.id })),
    })
    const scene = scenes.find((item) => item.id === id)
    if (scene) apply(scene)
  }

  apply(scenes.find((scene) => scene.id === __DEMO_SCENE__) ?? scenes[0]!)

  return { index, subagents, settings, prefs, writer, working, asking, demo }
}
