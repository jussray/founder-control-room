import { DESIGN_COMMANDS } from "./commands.js";

/** Source-owned design roles. Registration is not live staffing or execution. */
export const PRODUCT_DESIGNER_TEAM = {
  contract: "juss/product-designer-team@v1",
  status: "registered_source_only",
  executionAllowed: false,
  liveAgentExecutionProven: false,
  roles: [
    { id: "design-director", commandIds: ["intent", "critique"], responsibility: "Resolve user outcome, source visual and smallest repair scope.", tools: ["product-design"] },
    { id: "ux-researcher", commandIds: ["flow", "information"], responsibility: "Observe real user journeys and resolve navigation and task friction.", tools: ["product-design", "deep-research"] },
    { id: "visual-system-designer", commandIds: ["hierarchy", "layout", "spacing", "color", "components", "brand", "polish"], responsibility: "Preserve native tokens, components, hierarchy and brand.", tools: ["product-design", "figma"] },
    { id: "typographer", commandIds: ["typeset"], responsibility: "Evaluate font licensing, legibility, hierarchy, wrapping and approved type system.", tools: ["font-pairing", "product-design"] },
    { id: "interaction-designer", commandIds: ["states", "forms", "responsive", "touch", "motion", "feedback", "empty", "recovery"], responsibility: "Implement responsive interactions, truthful states and recovery paths.", tools: ["product-design", "playwright"] },
    { id: "accessibility-specialist", commandIds: ["accessibility"], responsibility: "Check semantics, keyboard, focus, contrast, zoom and reduced motion.", tools: ["playwright"] },
    { id: "design-copywriter", commandIds: ["copy"], responsibility: "Produce clear product-native language without invented claims.", tools: ["product-design"] },
    { id: "design-qa", commandIds: ["prove"], responsibility: "Independently compare the selected target and exact-head rendered result; record missing evidence.", tools: ["playwright", "product-design"] },
    { id: "game-visual-specialist", commandIds: [], responsibility: "Consult on applicable games only: original or license-verified assets, playable renderer, lighting, materials, camera and frame-performance evidence.", tools: ["game-development-studio"] },
  ],
  workflow: ["observe", "orient", "decide", "implement", "verify", "review"],
  skillEntryPoints: [
    ".agents/skills/control-room-design-implementation/SKILL.md",
    "skills/product-design-gate/SKILL.md",
    "skills/product-design-gate/TEAM.md",
    "skills/typescript-audit/SKILL.md",
    "skills/typescript-root-cause-debugger/SKILL.md",
    "skills/typescript-minimal-patch/SKILL.md",
    "skills/typescript-behavior-tests/SKILL.md",
    "skills/typescript-strict-review/SKILL.md",
    "skills/devil/SKILL.md",
    "skills/repair-to-proof/SKILL.md",
    "skills/continuity-proof-ledger/SKILL.md",
  ],
} as const;

/** Validate exclusive command ownership against the existing source deck. */
export function validateProductDesignerTeam(): boolean {
  const commands = DESIGN_COMMANDS.map(command => command.id);
  const owned = PRODUCT_DESIGNER_TEAM.roles.flatMap(role => [...role.commandIds] as string[]);
  return new Set(PRODUCT_DESIGNER_TEAM.roles.map(role => role.id)).size === PRODUCT_DESIGNER_TEAM.roles.length &&
    owned.length === commands.length && new Set(owned).size === commands.length &&
    commands.every(command => owned.includes(command));
}

/** Scope advisory roles to the command owners plus director and QA. */
export function selectProductDesignerRoles(commandIds: readonly string[], game: boolean): string[] {
  return PRODUCT_DESIGNER_TEAM.roles.filter(role => {
    if (role.id === "game-visual-specialist") return game;
    if (commandIds.length === 0) return true;
    return role.id === "design-director" || role.id === "design-qa" ||
      (role.commandIds as readonly string[]).some(id => commandIds.includes(id));
  }).map(role => role.id);
}
