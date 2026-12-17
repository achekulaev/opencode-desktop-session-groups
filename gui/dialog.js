// The dialog that names a group and sets its default folder and context, drawn by the host's dialog frame.

const ui = require("@opencode/ui");
const groups = require("./groups");

const LABEL = Object.freeze({ size: 13, weight: "medium", lineHeight: 20, color: "text-chrome", noWrap: true });
const HINT = Object.freeze({ size: 12, weight: "regular", lineHeight: 18, color: "text-muted", wrap: true });
const ERROR = Object.freeze({ size: 13, weight: "regular", lineHeight: 20, color: "status-danger", wrap: true });
const FIELD = Object.freeze({ w: "full", gap: 6 });

/** The nodes that are there. @param {(UiNode | null | undefined | false)[]} nodes @returns {UiNode[]} */
const compact = (nodes) => /** @type {UiNode[]} */ (nodes.filter(Boolean));

/**
 * @typedef {object} GroupDialogOptions
 * @property {string} title
 * @property {string} [parent] The group the new or edited group sits in.
 * @property {string} name
 * @property {string} directory
 * @property {string} context
 * @property {boolean} nested The name may hold `/` to make subgroups, as when creating a group.
 * @property {string} submit
 * @property {string} [current] The edited group's path; undefined when creating one.
 * @property {(input: { path: string, directory: string | undefined, context: string | undefined }) => Promise<void>} save
 *   Saves the group. Throw to keep the dialog open with the error's message; an empty message shows none.
 */

/**
 * @typedef {object} GroupDialogContext
 * @property {(parent: string | undefined) => ({ directory: string, from?: string } | undefined)} inherited Where
 *   sessions start when the group sets no folder: its parent's chain, else home.
 * @property {(parent: string | undefined) => { path: string, text: string }[]} contexts The context the group's
 *   parents give its sessions, outermost first.
 * @property {() => string | undefined} home
 * @property {(path: string) => boolean} exists
 * @property {() => boolean} browsable The folder picker can choose the server's folders: its paths are this machine's.
 */

/**
 * Adds the dialog; the function it returns opens it for one group and resolves once it closes.
 * @param {WindowContext} ctx
 * @param {{ Dialog: DialogService, Workspace: WorkspaceService }} services
 */
function createGroupDialog(ctx, services) {
    const { Dialog, Workspace } = services;
    const nameEditor = ctx.CreateEditor("");
    const folderEditor = ctx.CreateEditor("");
    const contextEditor = ctx.CreateEditor("");
    const changed = /** @type {ScriptSignal<[]>} */ (ctx.CreateSignal());

    /** @type {{ options: GroupDialogOptions, context: GroupDialogContext, error?: string, busy: boolean, resolve: () => void } | undefined} */
    let open;

    for (const editor of [nameEditor, folderEditor, contextEditor])
        editor.Changed.Connect(() => {
            if (open && open.error) {
                open.error = undefined;
                changed.Fire();
            }
        });

    function finish() {
        const current = open;
        open = undefined;
        if (current) current.resolve();
    }

    function close() {
        Dialog.Close();
        finish();
    }

    /** @returns {string | { error: string }} */
    function pathOf() {
        if (!open) return { error: "" };
        const { options, context } = open;
        const raw = nameEditor.Text().trim();
        if (!raw) return { error: "Give the group a name." };
        if (!options.nested && raw.includes("/")) return { error: "A group name can't contain /." };
        const path = groups.normalizePath(groups.joinPath(options.parent, raw));
        if (!path) return { error: "Give the group a name." };
        if (!options.current && context.exists(path)) return { error: `A group named ${groups.nameOf(path)} already exists.` };
        return path;
    }

    async function submit() {
        const current = open;
        if (!current || current.busy) return;
        const path = pathOf();
        if (typeof path !== "string") {
            current.error = path.error;
            return changed.Fire();
        }
        const text = contextEditor.Text().trim();
        if (text.length > groups.MAX_CONTEXT_LENGTH) {
            current.error = `The context is too long: keep it under ${groups.MAX_CONTEXT_LENGTH.toLocaleString()} characters.`;
            return changed.Fire();
        }
        current.busy = true;
        current.error = undefined;
        changed.Fire();
        try {
            await current.options.save({ path, directory: folderEditor.Text().trim() || undefined, context: text || undefined });
            if (open === current) close();
        } catch (failure) {
            const message = groups.errorMessage(failure);
            if (message) current.error = message;
        } finally {
            current.busy = false;
            changed.Fire();
        }
    }

    async function browse() {
        const current = open;
        if (!current) return;
        try {
            const picked = await Workspace.PickDirectoryAsync({ title: "Default folder" });
            if (picked && open === current) folderEditor.SetText(groups.shortFolder(picked, current.context.home()));
        } catch (failure) {
            current.error = groups.errorMessage(failure);
            changed.Fire();
        }
    }

    ctx.AddDialog({
        id: "group",
        title: "Session group",
        size: "normal",
        onDismiss: finish,
        render: (view) => {
            const current = open;
            if (!current) return null;
            const version = [
                changed.Version(),
                nameEditor.Version(),
                folderEditor.Version(),
                contextEditor.Version(),
                view.dark,
            ].join(":");
            return view.Memo("group-dialog", version, () => body(current));
        },
    });

    /** @param {NonNullable<typeof open>} current */
    function body(current) {
        const { options, context } = current;
        const home = context.home();
        const folder = context.inherited(options.parent);
        const inherited = !folder
            ? "the home folder"
            : folder.from
              ? `${groups.shortFolder(folder.directory, home)}, from ${groups.nameOf(folder.from)}`
              : `${groups.shortFolder(folder.directory, home)}, the home folder`;
        const chain = context.contexts(options.parent);
        const after =
            chain.length === 0 ? "" : ` It comes after the context of ${chain.map((entry) => groups.displayPath(entry.path)).join(", then ")}.`;

        const fields = [
            ui.col(FIELD, { key: "name" }, [
                ui.text("Name", LABEL),
                ui.field({
                    key: "name-field",
                    editor: nameEditor,
                    label: "Name",
                    placeholder: options.nested ? "Group name, or Parent/Group" : "Group name",
                    w: "full",
                    disabled: current.busy,
                    onSubmit: () => void submit(),
                }),
            ]),
            ui.col(FIELD, { key: "folder" }, [
                ui.text("Default folder", LABEL),
                ui.row({ key: "folder-row", w: "full", gap: 8, align: "center" }, compact([
                    ui.field({
                        key: "folder-field",
                        editor: folderEditor,
                        label: "Default folder",
                        placeholder: `Inherit: ${inherited}`,
                        grow: 1,
                        shrink: true,
                        minW: 0,
                        disabled: current.busy,
                        onSubmit: () => void submit(),
                    }),
                    context.browsable()
                        ? ui.button({
                              key: "folder-choose",
                              text: "Choose…",
                              variant: "neutral",
                              disabled: current.busy,
                              onPress: () => void browse(),
                          })
                        : null,
                ])),
                ui.text(`New sessions in this group start here. Leave it empty to use ${inherited}.`, HINT),
            ]),
            ui.col(FIELD, { key: "context" }, [
                ui.text("Context", LABEL),
                ui.field({
                    key: "context-field",
                    editor: contextEditor,
                    label: "Context",
                    placeholder: "What every session in this group should know: the project, where its code lives, how to work on it…",
                    multiline: true,
                    w: "full",
                    minH: 112,
                    maxH: 320,
                    disabled: current.busy,
                    onSubmit: () => void submit(),
                }),
                ui.text(
                    `Sessions in this group and its subgroups get this with every message, as instructions the chat doesn't show.${after}`,
                    HINT,
                ),
            ]),
        ];
        if (current.error) fields.push(ui.text(current.error, ERROR, { key: "error", role: "alert" }));

        return ui.col({ key: "group-dialog", w: "full" }, [
            ui.dialogHeader({ key: "group-dialog-header", title: options.title, wrapTitle: false }),
            ui.col({ key: "group-dialog-body", w: "full", px: 16, pt: 4, gap: 16 }, fields),
            ui.row({ key: "group-dialog-footer", w: "full", pad: 16, gap: 8, justify: "end", align: "center" }, [
                ui.button({ key: "group-dialog-cancel", text: "Cancel", variant: "neutral", onPress: close }),
                ui.button({
                    key: "group-dialog-submit",
                    text: options.submit,
                    variant: "primary",
                    loading: current.busy,
                    onPress: () => void submit(),
                }),
            ]),
        ]);
    }

    /**
     * Opens the dialog for one group. Resolves once it closes, saved or not.
     * @param {GroupDialogOptions} options
     * @param {GroupDialogContext} context
     * @returns {Promise<void>}
     */
    return function openGroupDialog(options, context) {
        finish();
        return new Promise((resolve) => {
            open = { options, context, busy: false, resolve };
            nameEditor.SetText(options.name);
            folderEditor.SetText(groups.shortFolder(options.directory, context.home()));
            contextEditor.SetText(options.context);
            changed.Fire();
            Dialog.Open("group");
            nameEditor.Focus();
            nameEditor.SelectAll();
        });
    };
}

module.exports = { createGroupDialog };
