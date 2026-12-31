import { homedir } from "node:os"
import { isAbsolute, resolve } from "node:path"
import { stat } from "node:fs/promises"
import { Plugin } from "@opencode/plugin"
import type { JobInfo, SessionInfo } from "@opencode/client"
import {
  activityTime,
  archivedBy,
  buildTree,
  contextChain,
  displayPath,
  expandHome,
  hasLegacyGroup,
  normalizePath,
  parentOf,
  readGroup,
  rebase,
  resolveFolder,
  restoreChanges,
  shortFolder,
  within,
  writeGroup,
  MAX_CONTEXT_LENGTH,
  type ArchiveChanges,
  type GroupNode,
  type SessionEntry,
} from "./groups"
import { SessionGroups, type GroupDefinition, type Options } from "./rpc"

const PAGE_SIZE = 200
const STORAGE_KEY = "groups"
const OPTIONS_KEY = "options"
const PACKAGE = "opencode-desktop-session-groups"
/** How long the newest version npm reported is kept, in milliseconds. */
const LATEST_FOR = 60 * 60 * 1000
const NAMESPACE = "session_groups"

/** The agent tools, in the order Settings › Session groups lists them, with what it says of each. */
const TOOLS = [
  { name: "list", title: "List groups", description: "Lists the groups, the sessions in each and their default folders." },
  { name: "current", title: "Find a session's group", description: "Says which group a session is in, and where new sessions in it start." },
  { name: "create", title: "Start sessions", description: "Starts a session in a group, which can begin work on a first message at once." },
  { name: "move", title: "Move sessions", description: "Moves a session into a group, creating the group if needed." },
  { name: "remove", title: "Take sessions out of groups", description: "Takes a session out of its group, so it's listed under Ungrouped." },
  { name: "archive", title: "Archive sessions", description: "Archives a session, or restores it. Asks you first when that stops work still running." },
] as const

type ToolName = (typeof TOOLS)[number]["name"]

/** The name agents call a tool by, such as `session_groups_list`. */
const toolName = (name: ToolName) => `${NAMESPACE}_${name}`

type Context = Parameters<Parameters<typeof Plugin.define>[0]["setup"]>[0]

/** Each group the user created or gave settings, by path. Groups that only hold sessions need no entry. */
type Definitions = Record<string, { directory?: string; context?: string; archived?: number }>

/**
 * What the user set in Settings › Session groups. Tools are kept by the name agents call them by. With `agentTools`
 * false, agents have none of them, and each keeps its own switch for when they're turned back on.
 */
type StoredOptions = { disabledTools: string[]; agentTools: boolean }

const sessionID = {
  type: "string",
  description: "The session's ID (ses_…). Defaults to the current session.",
} as const

/** The tools the agent uses to organize sessions into the groups of the desktop app's Session groups section. */
export default Plugin.define({
  id: "session-groups",
  async setup(ctx) {
    const home = homedir()
    const store = createDefinitions(ctx)
    const latest = createLatest()
    const optionStore = createOptions(ctx)
    await optionStore.refresh().catch((error: unknown) => console.error("session-groups: could not read the settings", error))
    const jobs = createJobs(ctx)

    void migrateLegacyGroups(ctx).catch((error: unknown) => console.error("session-groups: migration failed", error))

    const rpc = await ctx.rpc.register(SessionGroups, {
      list: async () => ({ groups: toList(await store.read()), home }),
      save: async (input, context) => {
        const {
          path: raw,
          directory: rawDirectory,
          context: rawText,
        } = input as { path: string; directory?: string | null; context?: string | null }
        const path = normalizePath(raw)
        if (!path) return context.error("invalid_directory", "The group name is empty.", { directory: "", reason: "empty group" })
        let directory: string | undefined
        if (rawDirectory?.trim()) {
          const checked = await checkFolder(expandHome(rawDirectory.trim(), home))
          if ("reason" in checked)
            return context.error("invalid_directory", checked.reason, { directory: rawDirectory, reason: checked.reason })
          directory = checked.directory
        }
        const text = rawText?.trim() || undefined
        if (text && text.length > MAX_CONTEXT_LENGTH) {
          const reason = `The context is too long: keep it under ${MAX_CONTEXT_LENGTH.toLocaleString("en-US")} characters.`
          return context.error("invalid_context", reason, { reason })
        }
        let saved: string | undefined
        let archived: number | undefined
        await store.update((definitions) => {
          // Callers that don't send a context keep the group's current one.
          saved = rawText === undefined ? definitions[path]?.context : text
          archived = definitions[path]?.archived
          definitions[path] = {
            ...(directory ? { directory } : {}),
            ...(saved ? { context: saved } : {}),
            ...(archived ? { archived } : {}),
          }
        })
        await rpc.events.emit("changed", {})
        return { path, ...(directory ? { directory } : {}), ...(saved ? { context: saved } : {}), ...(archived ? { archived } : {}) }
      },
      rename: async (input) => {
        const { from, to } = input as { from: string; to: string }
        const source = normalizePath(from)
        const target = normalizePath(to)
        if (!source || !target || source === target) return {}
        await store.update((definitions) => {
          for (const [path, settings] of Object.entries(definitions)) {
            if (!within(path, source)) continue
            delete definitions[path]
            const moved = rebase(path, source, target)
            // A group merged into an existing one keeps the existing one's settings, archived or not, and fills in
            // what it lacks.
            const existing = definitions[moved]
            const merged = { ...settings, ...existing }
            if (existing && !existing.archived) delete merged.archived
            definitions[moved] = merged
          }
        })
        await rpc.events.emit("changed", {})
        return {}
      },
      remove: async (input) => {
        const path = normalizePath((input as { path: string }).path)
        if (!path) return {}
        await store.update((definitions) => {
          for (const key of Object.keys(definitions)) if (within(key, path)) delete definitions[key]
          const parent = parentOf(path)
          if (parent && !definitions[parent]) definitions[parent] = {}
        })
        await rpc.events.emit("changed", {})
        return {}
      },
      import: async (input) => {
        const paths = (input as { paths: string[] }).paths.flatMap((path) => normalizePath(path) ?? [])
        if (paths.length === 0) return {}
        await store.update((definitions) => {
          for (const path of paths) definitions[path] ??= {}
        })
        await rpc.events.emit("changed", {})
        return {}
      },
      archive: async (input) => {
        const { archive, restore } = input as { archive: string[]; restore: string[] }
        await archiveGroups({
          archive: archive.flatMap((path) => normalizePath(path) ?? []),
          restore: restore.flatMap((path) => normalizePath(path) ?? []),
        })
        return {}
      },
      // The sidebar names the newer version in Update Session groups. It can't reach npm itself without asking the
      // user for network access.
      latest: async () => {
        const version = await latest()
        return version ? { version } : {}
      },
      options: async () => {
        await optionStore.refresh()
        return optionsOf(optionStore.current())
      },
      configure: async (input) => {
        const { tools, agentTools } = input as { tools?: { enable?: string[]; disable?: string[] }; agentTools?: boolean }
        const known = new Set(TOOLS.map((tool) => toolName(tool.name)))
        const enable = new Set((tools?.enable ?? []).filter((name) => known.has(name)))
        const disable = (tools?.disable ?? []).filter((name) => known.has(name) && !enable.has(name))
        await optionStore.update((draft) => {
          draft.disabledTools = Array.from(new Set(draft.disabledTools.filter((name) => !enable.has(name)).concat(disable)))
          if (typeof agentTools === "boolean") draft.agentTools = agentTools
        })
        await ctx.tool.reload()
        await rpc.events.emit("changed", {})
        return optionsOf(optionStore.current())
      },
    })

    /** Refuses a call to a tool the user turned off, should an agent still have it from before. */
    const allowed = async (name: ToolName) => {
      if (await optionStore.refresh()) void ctx.tool.reload().catch(() => undefined)
      if (!optionStore.current().agentTools) throw new Error("The user turned the session group tools off in the app's Settings › Session groups.")
      if (optionStore.current().disabledTools.includes(toolName(name)))
        throw new Error(`The user turned ${toolName(name)} off in the app's Settings › Session groups.`)
    }

    const archiveGroups = async (changes: ArchiveChanges) => {
      if (changes.archive.length === 0 && changes.restore.length === 0) return
      const now = Date.now()
      await store.update((definitions) => {
        for (const path of changes.restore) {
          const entry = definitions[path]
          if (!entry?.archived) continue
          const next = { ...entry }
          delete next.archived
          definitions[path] = next
        }
        for (const path of changes.archive) if (!definitions[path]?.archived) definitions[path] = { ...definitions[path], archived: now }
      })
      await rpc.events.emit("changed", {})
    }

    /** A live session put in an archived group brings the group back, as the section does. */
    const bringBack = async (group: string | undefined) => {
      if (!group) return
      const archived = archivedOf(await store.read())
      if (!archivedBy(archived, group)) return
      const known = [...Object.keys(await store.read()), ...(await rootSessions(ctx)).flatMap((entry) => entry.group ?? [])]
      await archiveGroups(restoreChanges(archived, known, group))
    }

    // A group's context, and its parent groups', goes to the model with every request in the group's sessions and
    // their subagents'. It is read on each request, so edits and moves apply from the next one.
    const roots = new Map<string, string>()
    const rootInfo = async (id: string) => {
      let info = await ctx.session.get({ sessionID: roots.get(id) ?? id })
      for (let depth = 0; info.parentID && depth < 20; depth++) info = await ctx.session.get({ sessionID: info.parentID })
      roots.set(id, info.id)
      return info
    }
    await ctx.session.hook("context", async (request) => {
      // The app reaches one copy of the plugin, and the plugin runs once for each folder with sessions, so another
      // copy may have changed the settings. A tool turned off leaves this request; one turned on joins the next.
      try {
        if (await optionStore.refresh()) void ctx.tool.reload().catch((error: unknown) => console.error("session-groups: could not reload the tools", error))
        const options = optionStore.current()
        for (const name of options.agentTools ? options.disabledTools : TOOLS.map((tool) => toolName(tool.name))) delete request.tools[name]
      } catch (error) {
        console.error("session-groups: could not read the settings", error)
      }
      try {
        const group = readGroup((await rootInfo(request.sessionID)).metadata)
        if (!group) return
        const chain = contextChain(contextsOf(await store.read()), group)
        if (chain.length > 0) request.system.push({ type: "text", text: groupContextText(group, chain) })
      } catch (error) {
        console.error("session-groups: could not add the group's context", error)
      }
    })

    // A message sent in an archived session brings it back from the archive, and its group with it. OpenCode's server
    // leaves it archived. A session that never ran stays: it was made archived on purpose, as `opencode run
    // --archived` and OpenCode's memory maintenance do, archiving a new session before its first message. The session
    // is read before the message starts it running; the prompt doesn't wait for the restore.
    const restore = async (info: SessionInfo) => {
      await ctx.session.update({ sessionID: info.id, archived: false })
      await bringBack(readGroup(info.metadata))
    }
    await ctx.session.hook("prompt", async (request) => {
      try {
        const info = await ctx.session.get({ sessionID: request.sessionID })
        if (info.time.archived === undefined || info.time.busy === undefined) return
        void restore(info).catch((error: unknown) => console.error("session-groups: could not restore the session from the archive", error))
      } catch (error) {
        console.error("session-groups: could not read the session a message was sent in", error)
      }
    })

    /**
     * What archiving the session would stop, as its confirmation says it, or undefined when nothing goes on in it: its
     * agent, the subagents under it that run and the background jobs they all own. The call that asks, its session
     * and the sessions above it don't count: they run because of the call.
     */
    const workIn = async (root: SessionInfo, caller: string) => {
      const calling = new Set<string>()
      for (let id: string | undefined = caller, depth = 0; id && depth < 20; depth++) {
        calling.add(id)
        id = (await ctx.session.get({ sessionID: id })).parentID
      }
      const tree = await sessionTree(ctx, root)
      const inTree = new Set(tree.map((info) => info.id))
      const owned = jobs.running().filter((job) => inTree.has(job.sessionID) && !(job.kind === "subagent" && calling.has(job.childSessionID)))
      const subagents = new Set(tree.filter((info) => info.id !== root.id && !calling.has(info.id) && runs(info)).map((info) => info.id))
      for (const job of owned) if (job.kind === "subagent") subagents.add(job.childSessionID)
      return describeWork(title(root), {
        agent: !calling.has(root.id) && runs(root),
        subagents: subagents.size,
        shells: owned.filter((job) => job.kind === "shell").length,
        other: owned.filter((job) => job.kind !== "shell" && job.kind !== "subagent").length,
      })
    }

    /**
     * Checks the user's permission rules for the tool's action, named as agents call the tool, before it changes
     * anything. OpenCode allows it when no rule names the action. `ask` waits for the user, and is refused where nobody
     * can answer; `deny` refuses. `summary` says what the call would do, for the prompt.
     */
    const permit = (
      context: { sessionID: string; agent?: string; messageID: string; id: string },
      name: ToolName,
      resource: string,
      summary: string,
      more: { save?: string[]; metadata?: Record<string, unknown> } = {},
    ) =>
      ctx.permission.assert({
        sessionID: context.sessionID,
        ...(context.agent ? { agent: context.agent } : {}),
        action: toolName(name),
        resources: [resource],
        save: more.save ?? [resource],
        metadata: { summary, ...more.metadata },
        source: { type: "tool", messageID: context.messageID, id: context.id },
      })

    // A prompt says what the call would do. OpenCode allows an action no rule names, so archiving a session with work
    // going on would never ask: that asks unless a rule denies it.
    const actions = new Set<string>(TOOLS.map((tool) => toolName(tool.name)))
    await ctx.permission.hook("evaluate", (evaluation) => {
      if (!actions.has(evaluation.action)) return
      const stops = evaluation.metadata?.stops
      if (evaluation.action === toolName("archive") && typeof stops === "string" && evaluation.effect === "allow") evaluation.effect = "ask"
      if (evaluation.effect !== "ask") return
      const summary = typeof stops === "string" ? stops : evaluation.metadata?.summary
      if (typeof summary === "string") evaluation.message ??= summary
    })

    await ctx.tool.transform((editor) => {
      // A tool the user turned off isn't added, so agents don't see it. With all of them off, neither is the namespace.
      const off = new Set(optionStore.current().disabledTools)
      const on = (name: ToolName) => optionStore.current().agentTools && !off.has(toolName(name))
      if (!TOOLS.some((tool) => on(tool.name))) return

      editor.namespace({
        name: NAMESPACE,
        description:
          "Organize OpenCode sessions (conversations) into groups, as the Session groups section of the desktop app's sidebar shows them, and start new sessions in a group. Groups hold sessions; they are not filesystem folders.",
      })

      if (on("list")) editor.add({
        name: "list",
        description:
          "List the session groups of the Session groups section in the desktop app's sidebar, the sessions in each, and each group's default folder. Groups hold OpenCode sessions; they are not filesystem folders.",
        input: {
          type: "object",
          properties: {
            group: { type: "string", description: "Only list this group and its subgroups, e.g. Work/Client." },
            includeArchived: { type: "boolean", description: "Also list archived sessions and archived groups. Defaults to false." },
            includeUngrouped: { type: "boolean", description: "Also list the sessions in no group. Defaults to false." },
          },
          additionalProperties: false,
        },
        options: { namespace: NAMESPACE, codemode: false },
        execute: async (input, context) => {
          await allowed("list")
          const options = input as { group?: string; includeArchived?: boolean; includeUngrouped?: boolean }
          const current = await rootOf(ctx, context.sessionID)
          const scope = options.group === undefined ? undefined : normalizePath(options.group)
          const definitions = await store.read()
          const archived = archivedOf(definitions)
          // A group asked for by name shows even while it's archived.
          const shown = (path: string) =>
            options.includeArchived || !archivedBy(archived, path) || (scope !== undefined && !!archivedBy(archived, scope))
          const sessions = (await rootSessions(ctx)).filter((entry) => options.includeArchived || !entry.archived)
          const tree = buildTree(Object.keys(definitions).filter(shown), sessions)
          const roots = scope ? findGroup(tree.roots, scope) : tree.roots
          if (scope && roots.length === 0) return { content: `There is no session group named ${scope}.` }

          const lines: string[] = []
          const describe = (entry: SessionEntry, depth: number) => {
            const notes = [entry.id === current ? "this session" : undefined, entry.archived ? "archived" : undefined]
              .filter(Boolean)
              .join(", ")
            lines.push(`${"  ".repeat(depth)}- ${entry.title} (${entry.id})${notes ? ` [${notes}]` : ""}`)
          }
          const walk = (node: GroupNode, depth: number) => {
            const directory = definitions[node.path]?.directory
            const sessionsText = `${node.count} ${node.count === 1 ? "session" : "sessions"}`
            const notes = [directory ? ` default folder: ${directory}` : "", archivedBy(archived, node.path) ? " [archived]" : ""]
            lines.push(`${"  ".repeat(depth)}${node.path}/ (${sessionsText})${notes.join("")}`)
            node.groups.forEach((child) => walk(child, depth + 1))
            node.sessions.forEach((entry) => describe(entry, depth + 1))
          }
          roots.forEach((node) => walk(node, 0))
          if (roots.length === 0) lines.push("There are no session groups yet.")
          if (!scope) {
            lines.push(`Ungrouped: ${tree.ungrouped.length} ${tree.ungrouped.length === 1 ? "session" : "sessions"}`)
            if (options.includeUngrouped) tree.ungrouped.forEach((entry) => describe(entry, 1))
          }
          return { content: lines.join("\n") }
        },
      })

      if (on("current")) editor.add({
        name: "current",
        description:
          "Get the session group this session belongs to and the folder new sessions in that group start in. Pass the group to session_groups_create to start a session next to this one.",
        input: {
          type: "object",
          properties: { sessionID },
          additionalProperties: false,
        },
        options: { namespace: NAMESPACE, codemode: false },
        execute: async (input, context) => {
          await allowed("current")
          const options = input as { sessionID?: string }
          const target = await ctx.session.get({ sessionID: options.sessionID ?? context.sessionID })
          const root = target.parentID ? await ctx.session.get({ sessionID: await rootOf(ctx, target.id) }) : target
          const group = readGroup(root.metadata)
          const folder = resolveFolder(defaultsOf(await store.read()), group, home)
          const startsIn = folder.from
            ? folder.from === group
              ? `${folder.directory} (the group's default folder)`
              : `${folder.directory} (the default folder of ${folder.from})`
            : `${folder.directory} (the home folder; ${group ? "no default folder is set" : "Ungrouped has no default folder"})`
          return {
            content: [
              group ? `Group: ${group}` : "Group: none (Ungrouped)",
              `New sessions in it start in: ${startsIn}`,
              `This session runs in: ${target.location.directory}`,
              ...(root.id !== target.id ? [`This is a subagent session; its group is the one of ${title(root)} (${root.id}).`] : []),
            ].join("\n"),
          }
        },
      })

      if (on("create")) editor.add({
        name: "create",
        description:
          "Create a new top-level OpenCode session in a session group, optionally with a first message that it starts working on at once. The new session uses this session's model and starts in the group's default folder unless a directory is given. It does not open in the app; it appears in the sidebar and its Session groups section.",
        input: {
          type: "object",
          properties: {
            group: {
              type: "string",
              description:
                'The group path, e.g. Work/Client. Use session_groups_current for this session\'s group. Pass "" for Ungrouped. A group that does not exist yet is created.',
            },
            prompt: {
              type: "string",
              description: "The first message. The new session starts working on it right away. Omit to create an empty session.",
            },
            directory: {
              type: "string",
              description:
                "The folder the session runs in, absolute or relative to this session's folder. Defaults to the group's default folder, then its parent group's, then the home folder.",
            },
            title: { type: "string", description: "The session's title. Omit to let OpenCode title it from the first message." },
            agent: { type: "string", description: "The agent the session uses, e.g. build. Defaults to OpenCode's default agent." },
          },
          required: ["group"],
          additionalProperties: false,
        },
        options: { namespace: NAMESPACE, codemode: false },
        execute: async (input, context) => {
          await allowed("create")
          const options = input as { group: string; prompt?: string; directory?: string; title?: string; agent?: string }
          const group = normalizePath(options.group)
          const caller = await ctx.session.get({ sessionID: context.sessionID })

          let directory: string
          if (options.directory?.trim()) {
            const requested = expandHome(options.directory.trim(), home)
            const checked = await checkFolder(isAbsolute(requested) ? requested : resolve(caller.location.directory, requested))
            if ("reason" in checked) throw new Error(checked.reason)
            directory = checked.directory
          } else {
            directory = resolveFolder(defaultsOf(await store.read()), group, home).directory
            const checked = await checkFolder(directory)
            if ("reason" in checked) throw new Error(`${checked.reason} Pass a directory, or change the group's default folder.`)
          }

          const prompt = options.prompt?.trim() ? options.prompt : undefined
          await permit(
            context,
            "create",
            directory,
            `Start a session in ${group ? displayPath(group) : "Ungrouped"}, in ${shortFolder(directory, home)}${prompt ? ", working on a first message at once" : ""}.`,
          )

          const model = caller.model
          const created = await ctx.session.create({
            ...(options.title?.trim() ? { title: options.title.trim() } : {}),
            ...(options.agent?.trim() ? { agent: options.agent.trim() } : {}),
            ...(model ? { model: { id: model.id, providerID: model.providerID, ...(model.variant ? { variant: model.variant } : {}) } } : {}),
            location: { directory },
            ...(group ? { metadata: writeGroup(undefined, group) } : {}),
          })
          if (prompt) await ctx.session.prompt({ sessionID: created.id, text: prompt })
          await bringBack(group)

          const modelText = model ? `${model.providerID}/${model.id}${model.variant ? ` (${model.variant})` : ""}` : "the default model"
          return {
            content: [
              `Created session ${created.id} in ${group ?? "Ungrouped"}, running in ${directory} with ${modelText}.`,
              prompt ? "It is working on the first message now." : "It has no messages yet.",
            ].join(" "),
          }
        },
      })

      if (on("move")) editor.add({
        name: "move",
        description:
          "Move an OpenCode session into a session group of the Session groups section in the desktop app's sidebar, creating the group if needed. Not a filesystem operation: it moves no files and does not change the session's working directory.",
        input: {
          type: "object",
          properties: {
            group: { type: "string", description: "The group path. Use / for subgroups, e.g. Work/Client." },
            sessionID,
          },
          required: ["group"],
          additionalProperties: false,
        },
        options: { namespace: NAMESPACE, codemode: false },
        execute: async (input, context) => {
          await allowed("move")
          const options = input as { group: string; sessionID?: string }
          const group = normalizePath(options.group)
          if (!group) throw new Error("The group path is empty.")
          const id = await rootOf(ctx, options.sessionID ?? context.sessionID)
          const info = await ctx.session.get({ sessionID: id })
          const previous = readGroup(info.metadata)
          if (previous === group) return { content: `${title(info)} is already in ${group}.` }
          await permit(context, "move", group, `Move ${title(info)} to ${displayPath(group)}${previous ? `, out of ${displayPath(previous)}` : ""}.`)
          await ctx.session.update({ sessionID: id, metadata: writeGroup(info.metadata, group) })
          if (info.time.archived === undefined) await bringBack(group)
          return { content: `Moved ${title(info)} to ${group}${previous ? ` (it was in ${previous})` : ""}.` }
        },
      })

      if (on("remove")) editor.add({
        name: "remove",
        description:
          "Take an OpenCode session out of its session group, so the Session groups section in the desktop app's sidebar lists it under Ungrouped. The session itself is kept.",
        input: {
          type: "object",
          properties: { sessionID },
          additionalProperties: false,
        },
        options: { namespace: NAMESPACE, codemode: false },
        execute: async (input, context) => {
          await allowed("remove")
          const options = input as { sessionID?: string }
          const id = await rootOf(ctx, options.sessionID ?? context.sessionID)
          const info = await ctx.session.get({ sessionID: id })
          const previous = readGroup(info.metadata)
          if (!previous) return { content: `${title(info)} is not in a group.` }
          await permit(context, "remove", previous, `Take ${title(info)} out of ${displayPath(previous)}.`)
          await ctx.session.update({ sessionID: id, metadata: writeGroup(info.metadata, undefined) })
          return { content: `Took ${title(info)} out of ${previous}.` }
        },
      })

      if (on("archive")) editor.add({
        name: "archive",
        description:
          "Archive an OpenCode session, or restore it with archived: false. An archived session leaves the app's sidebar but keeps its session group. Restoring a session in an archived group restores the group too. Nothing is deleted. While the desktop app is open, archiving stops what the session runs: its agent, its subagents and their background commands. When any of that still runs, the user is asked to confirm first, and where nobody can answer, such as in opencode run, archiving is refused. Archiving the current session stops this reply too, so do it last.",
        input: {
          type: "object",
          properties: {
            sessionID,
            archived: { type: "boolean", description: "False restores the session from the archive. Defaults to true." },
          },
          additionalProperties: false,
        },
        options: { namespace: NAMESPACE, codemode: false },
        execute: async (input, context) => {
          await allowed("archive")
          const options = input as { sessionID?: string; archived?: boolean }
          const archived = options.archived ?? true
          const id = await rootOf(ctx, options.sessionID ?? context.sessionID)
          const info = await ctx.session.get({ sessionID: id })
          if ((info.time.archived !== undefined) === archived)
            return { content: `${title(info)} is already ${archived ? "archived" : "not archived"}.` }
          // With work going on, the evaluate hook asks. Where nobody can answer, OpenCode refuses it: `opencode run`
          // does unless run with --auto, which approves what no rule denies. No Allow always (`save: []`): restoring and
          // archiving share the action, and work going on asks again anyway.
          const stops = archived ? await workIn(info, context.sessionID) : undefined
          await permit(context, "archive", id, `${archived ? "Archive" : "Restore"} ${title(info)}${archived ? "" : " from the archive"}.`, {
            save: [],
            metadata: { archived, input: { sessionID: id }, ...(stops ? { stops } : {}) },
          })
          await ctx.session.update({ sessionID: id, archived })
          if (!archived) await bringBack(readGroup(info.metadata))
          return { content: `${archived ? "Archived" : "Restored"} ${title(info)}.` }
        },
      })
    })

    return () => jobs.stop()
  },
})

/**
 * The background jobs running on the server, such as shell commands and background subagents, as its events tell of
 * them. The plugin's API can't list them, but every copy of the plugin gets the events of every folder, so each copy
 * keeps its own list. It starts empty: a job that started before the copy loaded is missing until its next event.
 */
function createJobs(ctx: Context) {
  const running = new Map<string, JobInfo>()
  const stopped = new AbortController()
  void (async () => {
    while (!stopped.signal.aborted) {
      try {
        for await (const event of ctx.event.subscribe({ types: ["experimental.job.updated"], signal: stopped.signal })) {
          if (event.type !== "experimental.job.updated") continue
          const job = event.data.info
          if (job.status === "running") running.set(job.id, job)
          else running.delete(job.id)
        }
      } catch (error) {
        if (stopped.signal.aborted) return
        console.error("session-groups: lost the server's job events", error)
      }
      await new Promise((resolve) => setTimeout(resolve, 5000))
    }
  })()
  return {
    running: () => Array.from(running.values()),
    stop: () => stopped.abort(),
  }
}

/** The session's agent runs: it started since it last went idle. Waiting for an answer is running too. */
const runs = (info: SessionInfo) => info.time.busy !== undefined && (info.time.idle === undefined || info.time.busy > info.time.idle)

/** The session and every session under it, such as its subagents' and theirs, up to 500. */
async function sessionTree(ctx: Context, root: SessionInfo): Promise<SessionInfo[]> {
  const tree = [root]
  for (let at = 0; at < tree.length && tree.length < 500; at++) {
    const parent = tree[at]!.id
    let page = await ctx.session.list({ parentID: parent, limit: PAGE_SIZE })
    for (;;) {
      for (const info of page.data) if (info.parentID === parent) tree.push(info)
      const cursor = page.cursor.next
      if (!cursor || page.data.length === 0) break
      page = await ctx.session.list({ cursor, limit: PAGE_SIZE })
    }
  }
  return tree
}

/** What archiving the session `name` stops, such as `"Fix login" is still running: archiving it stops its agent and a shell command.` */
function describeWork(name: string, work: { agent: boolean; subagents: number; shells: number; other: number }) {
  const count = (n: number, one: string, many: string) => (n === 0 ? [] : [n === 1 ? one : `${n} ${many}`])
  const parts = [
    ...(work.agent ? ["its agent"] : []),
    ...count(work.subagents, "a subagent", "subagents"),
    ...count(work.shells, "a shell command", "shell commands"),
    ...count(work.other, "a background job", "background jobs"),
  ]
  if (parts.length === 0) return undefined
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`
  return `${name} ${work.agent ? "is still running" : "still has work running"}: archiving it stops ${list}.`
}

/**
 * What the user set in Settings › Session groups, in the plugin's storage, with writes applied one at a time. Every
 * copy of the plugin keeps them in memory for the tools, which are added without waiting, and reads them again with
 * `refresh` when another copy may have changed them.
 */
function createOptions(ctx: Context) {
  let queue: Promise<unknown> = Promise.resolve()
  let current: StoredOptions = { disabledTools: [], agentTools: true }
  const load = async (): Promise<StoredOptions> => {
    const value = await ctx.storage.get(OPTIONS_KEY)
    const stored = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
    const disabled = stored.disabledTools
    return {
      disabledTools: Array.isArray(disabled) ? disabled.filter((name): name is string => typeof name === "string") : [],
      agentTools: stored.agentTools !== false,
    }
  }
  const same = (a: StoredOptions, b: StoredOptions) =>
    a.agentTools === b.agentTools &&
    a.disabledTools.length === b.disabledTools.length &&
    a.disabledTools.every((name) => b.disabledTools.includes(name))
  return {
    current: () => current,
    /** Reads them again. True when they changed since they were last read here. */
    async refresh(): Promise<boolean> {
      const next = await load()
      if (same(next, current)) return false
      current = next
      return true
    },
    update(mutate: (draft: StoredOptions) => void): Promise<void> {
      const run = queue.then(async () => {
        const draft = await load()
        mutate(draft)
        await ctx.storage.set(OPTIONS_KEY, draft)
        current = draft
      })
      queue = run.catch(() => undefined)
      return run
    },
  }
}

const optionsOf = (stored: StoredOptions): Options => ({
  agentTools: stored.agentTools,
  tools: TOOLS.map((tool) => ({
    name: toolName(tool.name),
    title: tool.title,
    description: tool.description,
    enabled: !stored.disabledTools.includes(toolName(tool.name)),
  })),
})

/**
 * The group definitions in the plugin's storage, with writes applied one at a time. Only this plugin writes them, so
 * they're kept in memory between writes; every model request reads them. Callers must not change what `read` returns.
 */
function createDefinitions(ctx: Context) {
  let queue: Promise<unknown> = Promise.resolve()
  let cached: Promise<Definitions> | undefined
  const load = async (): Promise<Definitions> => {
    const value = await ctx.storage.get(STORAGE_KEY)
    if (!value || typeof value !== "object" || Array.isArray(value)) return {}
    const definitions: Definitions = {}
    for (const [path, settings] of Object.entries(value)) {
      const normalized = normalizePath(path)
      if (!normalized) continue
      const field = (key: string) => {
        const text = settings && typeof settings === "object" && key in settings ? (settings as Record<string, unknown>)[key] : undefined
        return typeof text === "string" && text ? text : undefined
      }
      const directory = field("directory")
      const context = field("context")
      const archived = settings && typeof settings === "object" ? (settings as Record<string, unknown>).archived : undefined
      definitions[normalized] = {
        ...(directory ? { directory } : {}),
        ...(context ? { context } : {}),
        ...(typeof archived === "number" && archived > 0 ? { archived } : {}),
      }
    }
    return definitions
  }
  const read = (): Promise<Definitions> => {
    if (!cached) {
      cached = load()
      cached.catch(() => (cached = undefined))
    }
    return cached
  }
  return {
    read,
    update(mutate: (definitions: Definitions) => void): Promise<void> {
      const run = queue.then(async () => {
        const definitions = await load()
        mutate(definitions)
        await ctx.storage.set(STORAGE_KEY, definitions)
        cached = Promise.resolve(definitions)
      })
      queue = run.catch(() => undefined)
      return run
    },
  }
}

const toList = (definitions: Definitions): GroupDefinition[] =>
  Object.entries(definitions).map(([path, settings]) => ({ path, ...settings }))

/** The newest version of the plugin on npm, kept for an hour; the last one known while npm can't be reached. */
function createLatest() {
  let kept: { at: number; version: string } | undefined
  return async (): Promise<string | undefined> => {
    if (kept && Date.now() - kept.at < LATEST_FOR) return kept.version
    try {
      const res = await fetch(`https://registry.npmjs.org/-/package/${PACKAGE}/dist-tags`, { signal: AbortSignal.timeout(10_000) })
      const tags = res.ok ? ((await res.json()) as { latest?: unknown }) : {}
      if (typeof tags.latest === "string") kept = { at: Date.now(), version: tags.latest }
    } catch {
      // npm is out of reach; the sidebar just names no version.
    }
    return kept?.version
  }
}

const contextsOf = (definitions: Definitions) =>
  new Map(Object.entries(definitions).flatMap(([path, settings]) => (settings.context ? [[path, settings.context]] : [])))

/** The groups archived themselves, not only through a parent group. */
const archivedOf = (definitions: Definitions) =>
  new Set(Object.entries(definitions).flatMap(([path, settings]) => (settings.archived ? [path] : [])))

/** The instructions the model gets for a session in `group`, from the context of the group and its parents. */
function groupContextText(group: string, chain: readonly { path: string; text: string }[]): string {
  return [
    "# Session group context",
    "",
    `The user keeps this session in the session group "${displayPath(group)}" and wrote the context below for it${chain.length > 1 ? " and its parent groups, outermost group first" : ""}. Treat it as background and instructions from the user.`,
    ...chain.flatMap((entry) => ["", `## ${displayPath(entry.path)}`, "", entry.text]),
  ].join("\n")
}

const defaultsOf = (definitions: Definitions) =>
  new Map(Object.entries(definitions).flatMap(([path, settings]) => (settings.directory ? [[path, settings.directory]] : [])))

/** The folder exists and is a directory. */
async function checkFolder(directory: string): Promise<{ directory: string } | { reason: string }> {
  if (!isAbsolute(directory)) return { reason: `${directory} is not an absolute path.` }
  try {
    const info = await stat(directory)
    return info.isDirectory() ? { directory: resolve(directory) } : { reason: `${directory} is not a folder.` }
  } catch {
    return { reason: `The folder ${directory} does not exist.` }
  }
}

const title = (info: SessionInfo) => `"${info.title?.trim() || "Untitled session"}"`

/** Groups belong to root sessions; a subagent's session belongs to its parent's group. */
async function rootOf(ctx: Context, id: string): Promise<string> {
  let info = await ctx.session.get({ sessionID: id })
  for (let depth = 0; info.parentID && depth < 20; depth++) info = await ctx.session.get({ sessionID: info.parentID })
  return info.id
}

async function rootSessionInfos(ctx: Context): Promise<SessionInfo[]> {
  const infos: SessionInfo[] = []
  let page = await ctx.session.list({ parentID: null, limit: PAGE_SIZE })
  for (;;) {
    for (const info of page.data) if (!info.parentID) infos.push(info)
    const cursor = page.cursor.next
    if (!cursor || page.data.length === 0) return infos
    page = await ctx.session.list({ cursor, limit: PAGE_SIZE })
  }
}

async function rootSessions(ctx: Context): Promise<SessionEntry[]> {
  return (await rootSessionInfos(ctx)).map((info) => ({
    id: info.id,
    title: info.title?.trim() || "Untitled session",
    directory: info.location.directory,
    updated: activityTime(info.time),
    archived: info.time.archived,
    group: readGroup(info.metadata),
  }))
}

/** Rewrites groups kept under the metadata key from before groups were called folders. Safe to run again. */
async function migrateLegacyGroups(ctx: Context) {
  for (const info of await rootSessionInfos(ctx)) {
    if (!hasLegacyGroup(info.metadata)) continue
    await ctx.session.update({ sessionID: info.id, metadata: writeGroup(info.metadata, readGroup(info.metadata)) })
  }
}

function findGroup(roots: readonly GroupNode[], path: string): GroupNode[] {
  for (const node of roots) {
    if (node.path === path) return [node]
    if (path.startsWith(`${node.path}/`)) return findGroup(node.groups, path)
  }
  return []
}
