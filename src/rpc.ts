import { Rpc } from "@opencode/plugin/rpc"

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

const toolShape = object(
  { name: { type: "string" }, title: { type: "string" }, description: { type: "string" }, enabled: { type: "boolean" } },
  ["name", "title", "description", "enabled"],
)

const optionsShape = object({ agentTools: { type: "boolean" }, tools: { type: "array", items: toolShape } }, ["agentTools", "tools"])

/** What the server part keeps about each group, and the methods the sidebar edits it with. */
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
    latest: {
      input: object({}),
      output: object({ version: { type: "string" } }),
    },
    options: {
      input: object({}),
      output: optionsShape,
    },
    configure: {
      input: object({ tools: object({ enable: paths, disable: paths }), agentTools: { type: "boolean" } }),
      output: optionsShape,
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

/** One of the agent tools, as Settings › Session groups lists it. Agents don't see a tool that's off. */
export interface ToolOption {
  /** The tool's name as agents call it, such as `session_groups_list`. */
  readonly name: string
  readonly title: string
  readonly description: string
  readonly enabled: boolean
}

export interface Options {
  /** False: agents have none of the tools, and each keeps its own switch for when they're turned back on. */
  readonly agentTools: boolean
  readonly tools: readonly ToolOption[]
}

export interface GroupList {
  readonly groups: readonly GroupDefinition[]
  /** The home folder of the user running OpenCode: where Ungrouped sessions start. */
  readonly home: string
}
