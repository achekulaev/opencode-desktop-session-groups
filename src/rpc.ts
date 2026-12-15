import type { OpenCodeClient } from "@opencode/client"
import { Rpc } from "@opencode/plugin/rpc"
import { errorMessage, type ArchiveChanges } from "./groups"

const object = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
})

const groupShape = object(
  { path: { type: "string" }, directory: { type: "string" }, context: { type: "string" }, archived: { type: "number" } },
  ["path"],
)

const paths = { type: "array", items: { type: "string" } }

/** What the server part keeps about each group, and the methods the desktop part edits it with. */
export const SessionGroups = Rpc.define({
  id: "session-groups",
  methods: {
    list: {
      input: object({}),
      output: object({ groups: { type: "array", items: groupShape }, home: { type: "string" } }, ["groups", "home"]),
    },
    save: {
      input: object(
        { path: { type: "string" }, directory: { type: ["string", "null"] }, context: { type: ["string", "null"] } },
        ["path"],
      ),
      output: groupShape,
      errors: {
        invalid_directory: object({ directory: { type: "string" }, reason: { type: "string" } }, ["directory", "reason"]),
        invalid_context: object({ reason: { type: "string" } }, ["reason"]),
      },
    },
    rename: {
      input: object({ from: { type: "string" }, to: { type: "string" } }, ["from", "to"]),
      output: object({}),
    },
    remove: {
      input: object({ path: { type: "string" } }, ["path"]),
      output: object({}),
    },
    import: {
      input: object({ paths }, ["paths"]),
      output: object({}),
    },
    archive: {
      input: object({ archive: paths, restore: paths }, ["archive", "restore"]),
      output: object({}),
    },
  },
  events: {
    changed: { schema: { type: "object", additionalProperties: false } },
  },
})

/**
 * A group as the server part keeps it. A group with no `directory` inherits its parent's default folder. Its
 * `context` goes to the model with every request in its sessions, and in its subgroups' sessions, after the context
 * of its parent groups. An `archived` group and its subgroups are hidden, as archived sessions are.
 */
export interface GroupDefinition {
  readonly path: string
  readonly directory?: string
  readonly context?: string
  /** When the group was archived. */
  readonly archived?: number
}

export interface GroupList {
  readonly groups: readonly GroupDefinition[]
  /** The home folder of the user running OpenCode: where Ungrouped sessions start. */
  readonly home: string
}

/** How long to wait before each new try while the server part isn't running. */
const RETRY_DELAYS_MS = [100, 250, 500, 1000, 2000]

const unavailable = (error: unknown) =>
  !!error && typeof error === "object" && (error as { type?: unknown }).type === "rpc.unavailable"

/** The server answers, but the plugin's server part doesn't run there: the plugin isn't installed on that server. */
export class ServerPartMissing extends Error {}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Runs the call again while the server part isn't running. The server stops a folder's services, plugins included,
 * after a while without use, and answers the call that starts them again before the plugin has loaded. Every method
 * here can safely run twice. Rejects with an `Error`, so callers can show its message: a `ServerPartMissing` when the
 * server part never answered.
 */
async function retrying<T>(call: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await call()
    } catch (error) {
      const delay = RETRY_DELAYS_MS[attempt]
      if (unavailable(error) && delay !== undefined) {
        await wait(delay)
        continue
      }
      if (unavailable(error)) throw new ServerPartMissing("The plugin's server part is not running. Try again in a moment.")
      throw new Error(errorMessage(error))
    }
  }
}

/** Typed calls to the server part's RPC. JSON Schema leaves the RPC's own types unknown. */
export function groupsApi(client: OpenCodeClient) {
  const rpc = client.rpc(SessionGroups)
  return {
    list: () => retrying(async () => (await rpc.list({})) as GroupList),
    save: (path: string, directory: string | null, context: string | null) =>
      retrying(async () => (await rpc.save({ path, directory, context })) as GroupDefinition),
    rename: (from: string, to: string) => retrying(async () => void (await rpc.rename({ from, to }))),
    remove: (path: string) => retrying(async () => void (await rpc.remove({ path }))),
    import: (paths: readonly string[]) => retrying(async () => void (await rpc.import({ paths: [...paths] }))),
    archive: (changes: ArchiveChanges) =>
      retrying(async () => void (await rpc.archive({ archive: [...changes.archive], restore: [...changes.restore] }))),
    onChanged: (handler: () => void) => rpc.events.on("changed", () => handler()),
  }
}
