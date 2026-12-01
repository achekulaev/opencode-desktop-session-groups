import type { OpenCodeClient } from "@opencode/client"
import { Rpc } from "@opencode/plugin/rpc"

const object = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
})

const groupShape = object({ path: { type: "string" }, directory: { type: "string" }, context: { type: "string" } }, ["path"])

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
      input: object({ paths: { type: "array", items: { type: "string" } } }, ["paths"]),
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
 * of its parent groups.
 */
export interface GroupDefinition {
  readonly path: string
  readonly directory?: string
  readonly context?: string
}

export interface GroupList {
  readonly groups: readonly GroupDefinition[]
  /** The home folder of the user running OpenCode: where Ungrouped sessions start. */
  readonly home: string
}

/** Typed calls to the server part's RPC. JSON Schema leaves the RPC's own types unknown. */
export function groupsApi(client: OpenCodeClient) {
  const rpc = client.rpc(SessionGroups)
  return {
    list: async () => (await rpc.list({})) as GroupList,
    save: async (path: string, directory: string | null, context: string | null) =>
      (await rpc.save({ path, directory, context })) as GroupDefinition,
    rename: async (from: string, to: string) => void (await rpc.rename({ from, to })),
    remove: async (path: string) => void (await rpc.remove({ path })),
    import: async (paths: readonly string[]) => void (await rpc.import({ paths: [...paths] })),
    onChanged: (handler: () => void) => rpc.events.on("changed", () => handler()),
  }
}
