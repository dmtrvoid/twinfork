// The agent bundles bippy, whose main entry imports React only for `useFiber`, a hook the agent
// never calls. The agent must not carry a React of its own into the page under review: this
// empty module stands in for "react" in the agent's build (vite.agent.config.ts).
export default {};
