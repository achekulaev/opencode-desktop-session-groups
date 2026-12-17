// Turns demo mode on or off, and checks the demo scenes. See AGENTS.md.
//
//   node scripts/demo.mjs on      shows the scene DEMO_SCENE names, else the first one
//   node scripts/demo.mjs off     shows the user's own sessions again
//   node scripts/demo.mjs check   fails while demo mode is on, as before publishing

import { readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const { scenes, sceneProblems } = require("../gui/scenes.js")

const file = fileURLToPath(new URL("../gui/demo-scene.js", import.meta.url))
const header =
  "// The demo scene the sidebar shows, or null for the user's own sessions. `npm run demo` and `npm run build` write\n" +
  "// this file; keep it null in commits. See AGENTS.md.\n"

const fail = (message) => {
  console.error(message)
  process.exit(1)
}

const problems = scenes.flatMap(sceneProblems)
if (problems.length > 0) fail(`The demo scenes in gui/scenes.js have problems:\n${problems.join("\n")}`)

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"))
const manifest = readFileSync(new URL("../gui/plugin.toml", import.meta.url), "utf8")
const version = /^version = "([^"]+)"$/m.exec(manifest)?.[1]
if (version !== pkg.version) fail(`gui/plugin.toml has version ${version}, package.json ${pkg.version}. Keep them the same.`)

const write = (scene) => {
  const next = `${header}module.exports = /** @type {string | null} */ (${JSON.stringify(scene)});\n`
  // An unchanged file keeps the app's trust in the plugin, which every changed file asks for again.
  if (readFileSync(file, "utf8") !== next) writeFileSync(file, next)
}

switch (process.argv[2]) {
  case "on": {
    const scene = process.env.DEMO_SCENE || scenes[0].id
    if (!scenes.some((item) => item.id === scene))
      fail(`DEMO_SCENE: there is no scene "${scene}". The scenes are ${scenes.map((item) => item.id).join(", ")}.`)
    write(scene)
    console.log(`Demo mode is on, showing the ${scene} scene. Turn it off with npm run build.`)
    break
  }
  case "off":
    write(null)
    console.log("Demo mode is off.")
    break
  case "check":
    if (require("../gui/demo-scene.js") !== null) fail("Demo mode is on. Turn it off with npm run build.")
    break
  default:
    fail("Usage: node scripts/demo.mjs on | off | check")
}
