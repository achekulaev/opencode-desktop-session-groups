// The agent tools the plugin's server part adds, as Settings › Session groups lists them. A copy of `TOOLS` in
// `src/index.ts`, for settings search, which indexes the page before any server answers, and for demo mode. The page
// itself lists what each server says, as an older or newer server part has other tools.

/** @typedef {{ name: string, title: string, description: string }} AgentTool */

/** @type {readonly AgentTool[]} */
const AGENT_TOOLS = Object.freeze([
    { name: "session_groups_list", title: "List groups", description: "Lists the groups, the sessions in each and their default folders." },
    { name: "session_groups_current", title: "Find a session's group", description: "Says which group a session is in, and where new sessions in it start." },
    { name: "session_groups_create", title: "Start sessions", description: "Starts a session in a group, which can begin work on a first message at once." },
    { name: "session_groups_move", title: "Move sessions", description: "Moves a session into a group, creating the group if needed." },
    { name: "session_groups_remove", title: "Take sessions out of groups", description: "Takes a session out of its group, so it's listed under Ungrouped." },
    { name: "session_groups_archive", title: "Archive sessions", description: "Archives a session, or restores it. Asks you first when that stops work still running." },
]);

module.exports = { AGENT_TOOLS };
