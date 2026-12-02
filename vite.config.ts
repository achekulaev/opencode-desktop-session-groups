import { defineConfig } from "vite"
import { gui } from "@opencode/plugin/gui/vite"
import { sceneProblems } from "./src/demo/scene"
import { scenes } from "./src/demo/scenes"

// `vite build --mode demo` builds demo mode, which shows the scene DEMO_SCENE names, else the first one. See AGENTS.md.
export default defineConfig(({ mode }) => {
  const demo = mode === "demo"
  const scene = process.env.DEMO_SCENE || scenes[0]!.id
  const problems = scenes.flatMap(sceneProblems)
  if (demo && !scenes.some((item) => item.id === scene))
    problems.push(`DEMO_SCENE: there is no scene "${scene}". The scenes are ${scenes.map((item) => item.id).join(", ")}.`)
  if (problems.length > 0) throw new Error(`The demo scenes in src/demo/scenes.ts have problems:\n${problems.join("\n")}`)
  return {
    plugins: [gui()],
    define: { __DEMO__: JSON.stringify(demo), __DEMO_SCENE__: JSON.stringify(demo ? scene : "") },
  }
})
