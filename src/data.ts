import { createEffect, createMemo, createRoot, onCleanup, untrack } from "solid-js"
import type { SessionInfo } from "@opencode/client"
import type { Context, ServerRef } from "@opencode/plugin/gui"
import { writeGroup, type SessionEntry } from "./groups"
import { serverPrefs, type PrefsStore, type ServerPrefs } from "./prefs"
import { createSessionIndex, type SessionIndex } from "./sessions"
import { createGroupSettings, type GroupSettings } from "./settings"
import { createSubagentIndex, type SubagentIndex } from "./subagents"

/** The changes the panel makes to sessions. The panel updates its own copy of a session after each one. */
export interface SessionWriter {
  /** Writes the group into the session's metadata, keeping every other metadata key. */
  setGroup(sessionID: string, group: string | undefined): Promise<void>
  rename(sessionID: string, title: string): Promise<void>
  setArchived(sessionID: string, archived: boolean): Promise<void>
  /** Marks the session seen as it was when it went idle at `idle`. */
  view(sessionID: string, idle: number): Promise<void>
  /** Deletes the session with its messages and subagent sessions. */
  remove(sessionID: string): Promise<void>
  /** Creates an empty session; resolves its id. */
  create(input: { directory: string; group?: string; model?: SessionEntry["model"] }): Promise<string>
}

/** A session on a server. */
export interface SessionKey {
  readonly server: string
  readonly id: string
}

/** Demo mode only: what stands in for the session you're reading, opening a session and the search field. */
export interface DemoHooks {
  /** The session the panel highlights as the one you're reading. Reactive. */
  readonly current: () => SessionKey | undefined
  /** What a click on a session does instead of opening its tab. */
  readonly open: (session: SessionKey) => void
  /** What the scene types into the search field. Reactive. */
  readonly query: () => string
}

/** One server's sessions, groups and prefs, and where the panel's changes to them go. */
export interface ServerData {
  /** The server's `ServerRef.id`. */
  readonly id: string
  /** The app's own server. */
  readonly builtin: boolean
  /** As the app's Settings lists it. Reactive. */
  readonly name: () => string
  /** Its paths are this machine's paths, so the folder picker can choose its folders. Reactive. */
  readonly local: () => boolean
  /** Its event connection is up. Reactive. */
  readonly connected: () => boolean
  readonly index: SessionIndex
  readonly subagents: SubagentIndex
  readonly settings: GroupSettings
  /** Its collapsed groups and unread marks. */
  readonly prefs: ServerPrefs
  readonly writer: SessionWriter
  /** Sessions that are running, or whose subagents are. Reactive. */
  readonly working: () => ReadonlySet<string>
  /** Sessions waiting for the user to answer a question, or whose subagents are. Reactive. */
  readonly asking: () => ReadonlySet<string>
  /** Something was said or done in the session, beyond picking its agent, model or folder. */
  hasContent(sessionID: string): Promise<boolean>
}

/** Where the panel's servers come from, and the prefs they share. */
export interface PanelData {
  /** The servers the app lists, the app's own first. Reactive. */
  readonly servers: () => readonly ServerData[]
  readonly prefs: PrefsStore
  readonly demo?: DemoHooks
}

/** Messages a session can hold before anything is said in it: what the user picked for it. */
const SETUP_MESSAGES = new Set(["agent-switched", "model-switched", "location-switched"])
/** A session with more messages than this holds content. */
const CONTENT_PAGE = 20

/** The sessions and groups of every server the app lists, each loaded the first time the panel needs it. */
export function createLiveData(ctx: Context, prefs: PrefsStore): PanelData {
  const known = new Map<string, { data: ServerData; dispose: () => void }>()
  onCleanup(() => known.forEach((entry) => entry.dispose()))

  const servers = createMemo(() => {
    const refs = ctx.servers.list().flatMap((id) => {
      const ref = ctx.servers.get(id)
      return ref ? [ref] : []
    })
    const listed = new Set(refs.map((ref) => ref.id))
    for (const [id, entry] of known)
      if (!listed.has(id)) {
        entry.dispose()
        known.delete(id)
      }
    const ordered = [...refs.filter((ref) => ref.builtin), ...refs.filter((ref) => !ref.builtin)]
    return ordered.map((ref) => {
      let entry = known.get(ref.id)
      if (!entry) {
        const builtin = ref.builtin
        entry = untrack(() => createRoot((dispose) => ({ data: createServerData(ctx, prefs, ref.id, builtin), dispose })))
        known.set(ref.id, entry)
      }
      return entry.data
    })
  })

  return { servers, prefs }
}

function createServerData(ctx: Context, prefs: PrefsStore, id: string, builtin: boolean): ServerData {
  const ref = () => ctx.servers.get(id)
  const live = () => {
    const server = ref()
    return server?.connected ? server : undefined
  }
  const client = () => {
    const server = live()
    if (!server) throw new Error(`${ref()?.name ?? "The server"} is not connected.`)
    return server.client
  }
  const index = createSessionIndex(live, ctx.signal)
  return {
    id,
    builtin,
    name: () => ref()?.name ?? id,
    local: () => !!ref()?.local,
    connected: () => !!ref()?.connected,
    index,
    subagents: createSubagentIndex(live, index),
    settings: createGroupSettings(live, { builtin, prefs }),
    prefs: serverPrefs(prefs, id, builtin),
    working: createWorkingSessions(ref),
    asking: createAskingSessions(ref, index),
    async hasContent(sessionID) {
      const page = await client().message.list({ sessionID, limit: CONTENT_PAGE })
      return !!page.cursor.next || page.data.some((message) => !SETUP_MESSAGES.has(message.type))
    },
    writer: {
      async setGroup(sessionID, group) {
        const info = await client().session.get({ sessionID })
        await client().session.update({ sessionID, metadata: writeGroup(info.metadata, group) })
      },
      async rename(sessionID, title) {
        await client().session.update({ sessionID, title })
      },
      async setArchived(sessionID, archived) {
        await client().session.update({ sessionID, archived })
      },
      async view(sessionID, idle) {
        await client().session.view({ sessionID, idle })
      },
      async remove(sessionID) {
        await client().session.remove({ sessionID })
      },
      async create({ directory, group, model }) {
        const created = await client().session.create({
          location: { directory },
          ...(model ? { model } : {}),
          ...(group ? { metadata: writeGroup(undefined, group) } : {}),
        })
        return created.id
      },
    },
  }
}

/** The sessions, and every session above each of them up to its root. */
function withParents(data: ServerRef["data"], ids: Iterable<string>) {
  const found = new Set<string>()
  for (const id of ids)
    for (let current: string | undefined = id; current && !found.has(current); ) {
      found.add(current)
      current = (data.session.get(current) as SessionInfo | undefined)?.parentID
    }
  return found
}

/**
 * Sessions that are running, or whose subagents are, as the app's sidebar decides it for root sessions: a running
 * session and every session above it, up to its root. Reactive.
 */
function createWorkingSessions(server: () => ServerRef | undefined) {
  return createMemo(() => {
    const data = server()?.data
    if (!data) return new Set<string>()
    const busy = (id: string) =>
      data.session.status(id) === "running" || data.session.pending.list(id).some((item) => item.type !== "synthetic")
    const running = data.session.list().flatMap((info) => (busy(info.id) ? [info.id] : []))
    return withParents(data, [...running, ...data.session.active()])
  })
}

/** The forms that ask the user something, as the app's sidebar counts them. */
const QUESTION_KINDS = new Set(["question", "mcp-elicitation", "websearch.provider"])

/**
 * Sessions with a question waiting for the user's answer, and every session above them, up to their root. Reactive.
 */
function createAskingSessions(server: () => ServerRef | undefined, index: SessionIndex) {
  // The app reads the questions of open tabs only, and hears of new ones as they're asked. A running session may have
  // asked before this window connected, so the panel reads its questions too, and a reconnect reads them again.
  createEffect(() => {
    const ref = server()
    if (!ref?.connected || index.state.status === "idle") return
    const { form } = ref.data.session
    const ids = new Set([...ref.data.session.active(), ...form.sessions()])
    untrack(() => ids.forEach((id) => void form.sync(id).catch(() => {})))
  })
  return createMemo(() => {
    const data = server()?.data
    if (!data) return new Set<string>()
    const { form } = data.session
    return withParents(
      data,
      form.sessions().filter((id) => form.list(id)?.some((item) => QUESTION_KINDS.has(String(item.metadata?.kind)))),
    )
  })
}
