import { createSignal, onCleanup } from "solid-js"
import { createStore, produce, reconcile } from "solid-js/store"
import type { SessionInfo } from "@opencode/client"
import { createKeyed, type ServerRef } from "@opencode/plugin/gui"
import { activityTime, errorMessage, readGroup, type SessionEntry } from "./groups"

const PAGE_SIZE = 200
const READY_TIMEOUT_MS = 15_000

type Status = "idle" | "loading" | "ready" | "error"

export type SessionIndex = ReturnType<typeof createSessionIndex>

/** The server while its event connection is up; undefined otherwise. Reactive. */
export type ServerSource = () => ServerRef | undefined

/** The session never ran and holds no history: not a fork, no tokens used, as one the user just created. */
const neverRan = (info: SessionInfo) =>
  info.time.busy === undefined &&
  info.time.idle === undefined &&
  !info.fork &&
  info.tokens.input === 0 &&
  info.tokens.output === 0

function toEntry(info: SessionInfo): SessionEntry {
  return {
    id: info.id,
    title: info.title?.trim() || "Untitled session",
    directory: info.location.directory,
    updated: activityTime(info.time),
    archived: info.time.archived,
    idle: info.time.idle,
    viewed: info.time.viewed,
    failed: info.outcome === "failed",
    empty: neverRan(info),
    model: info.model
      ? { providerID: info.model.providerID, id: info.model.id, ...(info.model.variant ? { variant: info.model.variant } : {}) }
      : undefined,
    group: readGroup(info.metadata),
  }
}

/** The later of two optional times. */
export const latest = (a: number | undefined, b: number | undefined) =>
  a === undefined ? b : b === undefined ? a : Math.max(a, b)

/**
 * Every root session of one server, archived ones included, kept current from the server's events and loaded again
 * each time its connection comes back. It loads the first time something asks for it, so windows that never show the
 * panel make no requests.
 */
export function createSessionIndex(server: ServerSource, signal: AbortSignal) {
  const [state, setState] = createStore<{
    byId: Record<string, SessionEntry>
    status: Status
    refreshing: boolean
    error?: string
  }>({ byId: {}, status: "idle", refreshing: false })
  const [wanted, setWanted] = createSignal(false)
  let waiters: (() => void)[] = []
  let generation = 0

  const settle = () => {
    const pending = waiters
    waiters = []
    pending.forEach((resolve) => resolve())
  }

  const load = async (server: ServerRef, signal: AbortSignal) => {
    const run = ++generation
    setState(state.status === "ready" ? { refreshing: true } : { status: "loading", error: undefined })
    try {
      const next: Record<string, SessionEntry> = {}
      let page = await server.client.session.list({ parentID: null, limit: PAGE_SIZE }, { signal })
      for (;;) {
        for (const info of page.data) if (!info.parentID) next[info.id] = toEntry(info)
        const cursor = page.cursor.next
        if (!cursor || page.data.length === 0) break
        page = await server.client.session.list({ cursor, limit: PAGE_SIZE }, { signal })
      }
      if (run !== generation) return
      setState("byId", reconcile(next))
      setState({ status: "ready", refreshing: false, error: undefined })
    } catch (error) {
      if (run !== generation || signal.aborted) return
      setState(state.status === "ready" ? { refreshing: false } : { status: "error", refreshing: false, error: errorMessage(error) })
    }
    settle()
  }

  const refreshOne = async (server: ServerRef, sessionID: string) => {
    try {
      const info = await server.client.session.get({ sessionID })
      if (info.parentID) return
      const next = toEntry(info)
      const known = state.byId[info.id]
      // A read can land before the server saved the latest run, so read times only move forward.
      const merged = known
        ? {
            ...next,
            idle: latest(known.idle, next.idle),
            viewed: latest(known.viewed, next.viewed),
            updated: Math.max(known.updated, next.updated),
            empty: known.empty && next.empty,
          }
        : next
      setState(produce((draft) => void (draft.byId[info.id] = merged)))
    } catch {
      // The session is gone or the server is unreachable; the next full load settles it.
    }
  }

  const patch = (id: string, fields: Partial<Omit<SessionEntry, "id">>) => {
    if (!state.byId[id]) return
    setState(produce((draft) => void (draft.byId[id] = { ...draft.byId[id]!, ...fields })))
  }

  /** A run ended: the session went idle, as the server records it. */
  const finished = (id: string, at: number, failed: boolean) => {
    const entry = state.byId[id]
    if (!entry) return
    patch(id, { idle: Math.max(at, (entry.idle ?? at - 1) + 1), failed, updated: Math.max(entry.updated, at) })
  }

  /** Something happened in the session, so it's not empty anymore. */
  const used = (id: string) => {
    if (state.byId[id]?.empty) patch(id, { empty: false })
  }

  const remove = (id: string) => setState(produce((draft) => void delete draft.byId[id]))

  createKeyed(
    () => wanted() && server(),
    (server) => {
      const controller = new AbortController()
      const refresh = (id: string) => void refreshOne(server, id)
      const listeners = [
        server.data.on("session.created", (event) => {
          if (!event.data.parentID) refresh(event.data.sessionID)
        }),
        server.data.on("session.renamed", (event) => patch(event.data.sessionID, { title: event.data.title.trim() || "Untitled session" })),
        server.data.on("session.metadata.updated", (event) =>
          patch(event.data.sessionID, { group: readGroup(event.data.metadata) }),
        ),
        server.data.on("session.archived", (event) => refresh(event.data.sessionID)),
        server.data.on("session.unarchived", (event) => patch(event.data.sessionID, { archived: undefined })),
        server.data.on("session.moved", (event) => patch(event.data.sessionID, { directory: event.data.location.directory })),
        server.data.on("session.deleted", (event) => remove(event.data.sessionID)),
        // These add to a session without starting a run.
        server.data.on("session.shell.started", (event) => used(event.data.sessionID)),
        server.data.on("session.synthetic", (event) => used(event.data.sessionID)),
        server.data.on("session.skill.activated", (event) => used(event.data.sessionID)),
        server.data.on("session.inbox.enqueued", (event) => used(event.data.sessionID)),
        // Unread: the session went idle after the user last viewed it.
        server.data.on("session.execution.started", (event) => {
          const entry = state.byId[event.data.sessionID]
          if (entry) patch(event.data.sessionID, { updated: Math.max(entry.updated, event.created), empty: false })
        }),
        server.data.on("session.execution.succeeded", (event) => finished(event.data.sessionID, event.created, false)),
        server.data.on("session.execution.failed", (event) => finished(event.data.sessionID, event.created, true)),
        server.data.on("session.execution.interrupted", (event) => {
          if (event.data.reason !== "shutdown") finished(event.data.sessionID, event.created, false)
        }),
        server.data.on("session.viewed", (event) => {
          const entry = state.byId[event.data.sessionID]
          patch(event.data.sessionID, { viewed: latest(entry?.viewed, event.data.idle) })
        }),
      ]
      onCleanup(() => {
        controller.abort()
        listeners.forEach((off) => off())
      })
      void load(server, controller.signal)
    },
  )

  return {
    state,
    entries: () => Object.values(state.byId),
    get: (id: string): SessionEntry | undefined => state.byId[id],
    patch,
    remove,
    /** Starts loading on first use; resolves once the first load finished or failed. */
    ensure(): Promise<void> {
      setWanted(true)
      if (state.status === "ready" || state.status === "error") return Promise.resolve()
      return new Promise((resolve) => {
        waiters.push(resolve)
        setTimeout(settle, READY_TIMEOUT_MS)
      })
    },
    /** Loads every session again, e.g. to pick up activity that changed their order. */
    refresh() {
      if (!wanted()) return void setWanted(true)
      const current = server()
      if (current && !state.refreshing && state.status !== "loading") void load(current, signal)
    },
  }
}
