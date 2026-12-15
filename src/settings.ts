import { createMemo, createSignal, onCleanup } from "solid-js"
import { createStore, reconcile } from "solid-js/store"
import { createKeyed } from "@opencode/plugin/gui"
import type { PrefsStore } from "./prefs"
import { groupsApi, ServerPartMissing, type GroupDefinition } from "./rpc"
import type { ServerSource } from "./sessions"

const READY_TIMEOUT_MS = 15_000

export type GroupSettings = ReturnType<typeof createGroupSettings>

/** The message for a server that doesn't run the plugin's server part. */
export const MISSING_MESSAGE =
  "Install the plugin on that server too, with opencode plugin add opencode-desktop-session-groups, to keep groups, default folders and context there."

/**
 * The groups one server's plugin server part keeps, with their default folders, kept current from its `changed`
 * event. Like the session index, it loads on first use. On the app's own server, empty groups kept in the desktop app
 * before they moved to the server are imported once from `prefs`.
 */
export function createGroupSettings(server: ServerSource, options: { readonly builtin: boolean; readonly prefs: PrefsStore }) {
  const { builtin, prefs } = options
  const [state, setState] = createStore<{
    groups: GroupDefinition[]
    home?: string
    loaded: boolean
    /** The server answers, but doesn't run the plugin's server part. */
    missing: boolean
  }>({
    groups: [],
    loaded: false,
    missing: false,
  })
  const [wanted, setWanted] = createSignal(false)
  let waiters: (() => void)[] = []

  const settle = () => {
    const pending = waiters
    waiters = []
    pending.forEach((resolve) => resolve())
  }

  const api = () => {
    const source = server()
    if (!source) throw new Error("The server is not connected.")
    return groupsApi(source.client)
  }

  const load = async () => {
    try {
      const list = await api().list()
      setState("groups", reconcile([...list.groups], { key: "path" }))
      setState({ home: list.home, loaded: true, missing: false })
      const local = builtin ? prefs.value.groups : []
      if (local.length > 0) {
        await api().import(local)
        prefs.update((draft) => {
          draft.groups = []
        })
      }
    } catch (error) {
      // Without the server part, the groups come from the sessions alone. The app's own server runs it, so there, and
      // on a server it answered on before, it's only starting. Else the server is unreachable, and the next change or
      // refresh loads again.
      if (error instanceof ServerPartMissing && !builtin && !state.loaded) setState({ loaded: true, missing: true })
    }
    settle()
  }

  createKeyed(
    () => wanted() && server(),
    () => {
      try {
        onCleanup(api().onChanged(() => void load()))
      } catch {
        // Not connected after all; the next connection listens again.
      }
      void load()
    },
  )

  const defaults = createMemo(
    () => new Map(state.groups.flatMap((group) => (group.directory ? [[group.path, group.directory] as const] : []))),
  )

  const contexts = createMemo(
    () => new Map(state.groups.flatMap((group) => (group.context ? [[group.path, group.context] as const] : []))),
  )

  const archived = createMemo(() => new Set(state.groups.flatMap((group) => (group.archived ? [group.path] : []))))

  return {
    api,
    /** Every group the server keeps, empty ones included. Reactive. */
    paths: () => state.groups.map((group) => group.path),
    /** Each group's own default folder, by path. Reactive. */
    defaults,
    /** Each group's own context, by path. Reactive. */
    contexts,
    /** The groups archived themselves; their subgroups are archived with them. Reactive. */
    archived,
    /** The home folder of the user running OpenCode on the server; undefined until loaded. Reactive. */
    home: () => state.home,
    /** The server doesn't run the plugin's server part, so it keeps no groups of its own. Reactive. */
    missing: () => state.missing,
    ensure(): Promise<void> {
      setWanted(true)
      if (state.loaded) return Promise.resolve()
      return new Promise((resolve) => {
        waiters.push(resolve)
        setTimeout(settle, READY_TIMEOUT_MS)
      })
    },
    refresh() {
      if (!wanted()) return void setWanted(true)
      if (server()) void load()
    },
  }
}
