/**
 * ECC Plugin for OpenCode
 *
 * This package provides the published ECC OpenCode plugin module:
 * - Plugin hooks (auto-format, TypeScript check, console.log warning, env injection, etc.)
 * - Custom tools (run-tests, check-coverage, security-audit, format-code, lint-check, git-summary)
 * - Bundled reference config/assets for the wider ECC OpenCode setup
 *
 * Usage:
 *
 * Option 1: Install via npm
 * ```bash
 * npm install ecc-universal
 * ```
 *
 * Then add to your opencode.json:
 * ```json
 * {
 *   "plugin": ["ecc-universal"]
 * }
 * ```
 *
 * That enables the published plugin module only. For ECC commands, agents,
 * prompts, and instructions, use this repository's `.opencode/opencode.json`
 * as a base or copy the bundled `.opencode/` assets into your project.
 *
 * Option 2: Clone and use directly
 * ```bash
 * git clone https://github.com/affaan-m/ECC
 * cd ECC
 * npm install          # root dev dependencies (provides TypeScript)
 * npm run build:opencode
 * opencode
 * ```
 *
 * The build step is mandatory for direct-clone use: `package.json`'s
 * entry point is the compiled `.opencode/dist/index.js`, which is not
 * committed. (`prepack` runs the same build automatically, but only
 * when publishing/packing via npm — it does not help a plain clone.)
 *
 * @packageDocumentation
 */

// Export the main plugin
// The default package export targets OpenCode 2.x's definition loader.
// OpenCode 1.x's function-only loader cannot load this package entry. The
// named V1 factory in plugins/ecc-hooks.ts is retained for migration only.
export { default } from "./plugins/ecc-hooks.ts"
