import { createMemo, createSignal, onCleanup } from "solid-js"
import { createStore, reconcile } from "solid-js/store"
import { createKeyed, type Context } from "@opencode/plugin/gui"
import type { PrefsStore } from "./prefs"
import { groupsApi, type GroupDefinition } from "./rpc"
import { builtinServer } from "./sessions"

const READY_TIMEOUT_MS = 15_000

export type GroupSettings = ReturnType<typeof createGroupSettings>

/**
 * The groups the server part keeps, with their default folders, kept current from its `changed` event. Like the
 * session index, it loads on first use. Empty groups kept in the desktop app before they moved to the server are
 * imported once.
 */
export function createGroupSettings(ctx: Context, prefs: PrefsStore) {
  const [state, setState] = createStore<{ groups: GroupDefinition[]; home?: string; loaded: boolean }>({
    groups: [],
    loaded: false,
  })
  const [wanted, setWanted] = createSignal(false)
  let waiters: (() => void)[] = []

  const settle = () => {
    const pending = waiters
    waiters = []
    pending.forEach((resolve) => resolve())
  }

  const api = () => groupsApi(ctx.client)

  const load = async () => {
    try {
      const list = await api().list()
      setState("groups", reconcile([...list.groups], { key: "path" }))
      setState({ home: list.home, loaded: true })
      const local = prefs.value.groups
      if (local.length > 0) {
        await api().import(local)
        prefs.update((draft) => {
          draft.groups = []
        })
      }
    } catch {
      // The server is unreachable; the next change or refresh loads again.
    }
    settle()
  }

  createKeyed(
    () => wanted() && builtinServer(ctx),
    () => {
      onCleanup(api().onChanged(() => void load()))
      void load()
    },
  )

  const defaults = createMemo(
    () => new Map(state.groups.flatMap((group) => (group.directory ? [[group.path, group.directory] as const] : []))),
  )

  const contexts = createMemo(
    () => new Map(state.groups.flatMap((group) => (group.context ? [[group.path, group.context] as const] : []))),
  )

  return {
    api,
    /** Every group the server keeps, empty ones included. Reactive. */
    paths: () => state.groups.map((group) => group.path),
    /** Each group's own default folder, by path. Reactive. */
    defaults,
    /** Each group's own context, by path. Reactive. */
    contexts,
    /** The home folder of the user running OpenCode; undefined until loaded. Reactive. */
    home: () => state.home,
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
      void load()
    },
  }
}
