import { Show } from "solid-js"
import { Command, Panel, Plugin, Slot, Store, Style, type PanelTab } from "@opencode/plugin/gui"
import { createActions } from "./actions"
import { createLiveData } from "./data"
import { createDemoData } from "./demo"
import { createHeaderGroup, createPanelView, Spinner } from "./panel"
import { initialPrefs, LEGACY_PREFS_KEY, migratePrefs, PrefsSchema } from "./prefs"
import folderOpen from "./icons/folder-open.svg?raw"
import css from "./styles.css?inline"

const GROUP = "Session groups"

export default Plugin.define({
  stores: {
    prefs: Store.global(PrefsSchema, initialPrefs, LEGACY_PREFS_KEY),
  },
  icons: { folderOpen },
  setup(ctx) {
    ctx.add(Style, css)
    migratePrefs(ctx.stores.prefs)

    // `npm run demo` builds the panel with made-up sessions for screenshots; every other build leaves demo mode out.
    const data = __DEMO__ ? createDemoData(ctx) : createLiveData(ctx, ctx.stores.prefs)
    const { index, subagents, settings } = data
    const actions = createActions(ctx, data)
    const SessionsView = createPanelView(ctx, data, actions, ctx.icons)
    const HeaderGroup = createHeaderGroup(ctx, actions)

    // Pinned, so the panel is in every session's side region and stays there as you jump between sessions.
    const tab: PanelTab = {
      id: "main",
      get title() {
        const count = actions.unreadCount()
        const parts = ["Sessions"]
        if (count > 0) parts.push(`${count} unread`)
        if (actions.anyWorking()) parts.push("working")
        return parts.join(", ")
      },
      pinned: true,
      label: () => {
        // The tab strip shows the dot and spinner even while the panel has not been opened yet.
        void index.ensure()
        return (
          <span class="sf-tab-label">
            Sessions
            <Show when={actions.unreadCount() > 0}>
              <span class="sf-unread sf-tab-dot" aria-hidden="true" />
            </Show>
            {/* While at least one session is working, so it shows from other tabs too. One that waits for an answer
                counts as unread instead. */}
            <Show when={actions.anyWorking()}>
              <Spinner size={12} />
            </Show>
          </span>
        )
      },
    }
    ctx.add(Panel, {
      id: "main",
      region: "side",
      width: 320,
      mobile: { title: "Sessions", order: 60, kind: "menu", icon: "folder" },
      list: () => [tab],
      focus: () => {
        index.refresh()
        subagents.refresh()
        settings.refresh()
      },
      render: (props) => <SessionsView panel={props} />,
    })

    ctx.add(Slot, { at: "session.header", render: (input) => <HeaderGroup input={input} /> })

    const current = () => ctx.sessions.current()
    const root = () => {
      const session = current()
      return session && actions.isRoot(session) ? session : undefined
    }

    ctx.add(
      Command,
      (): Command => ({
        id: "move",
        title: "Move session to group…",
        description: "Or type /group Work/Client",
        group: GROUP,
        section: "session",
        keywords: "group organize sort",
        slash: { name: "group", arguments: true },
        enabled: !!root(),
        run: (input) => {
          const session = root()
          if (session) void actions.moveWithPicker(session.id, input)
        },
      }),
    )

    ctx.add(
      Command,
      (): Command => ({
        id: "file-away",
        title: "File session away…",
        description: "Move it to a group and archive it",
        group: GROUP,
        section: "session",
        keywords: "group archive",
        enabled: !!root(),
        run: () => {
          const session = root()
          if (session) void actions.fileAway(session.id)
        },
      }),
    )

    ctx.add(
      Command,
      (): Command => {
        const session = root()
        return {
          id: "remove",
          title: "Remove session from group",
          group: GROUP,
          section: "session",
          keywords: "group ungroup",
          enabled: !!session && !!actions.groupOf(session),
          run: () => {
            if (session) void actions.move(session.id, undefined)
          },
        }
      },
    )

    ctx.add(Command, {
      id: "new-group",
      title: "New session group…",
      group: GROUP,
      keywords: "group create",
      run: () => void actions.newGroup(),
    })

    ctx.add(
      Command,
      (): Command => ({
        id: "show",
        title: "Show Sessions panel",
        group: GROUP,
        section: "navigation",
        keywords: "group panel sessions",
        enabled: !!current(),
        run: () => actions.showPanel(),
      }),
    )
  },
})
