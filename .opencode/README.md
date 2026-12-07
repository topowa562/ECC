# OpenCode ECC Plugin

> WARNING: This README is specific to OpenCode usage.
> If you installed ECC via npm (e.g. `npm install opencode-ecc`), refer to the root README instead.

ECC plugin for OpenCode - agents, commands, hooks, and skills.

## Installation

## Installation Overview

There are two ways to use ECC:

1. **npm package (recommended for most users)**
   Install via npm/bun/yarn and use the `ecc-install` CLI to set up rules and agents.

2. **Direct clone / plugin mode**
   Clone the repository and run OpenCode directly inside it.

Choose the method that matches your workflow below.

### Option 1: npm Package

```bash
npm install ecc-universal
```

Add to your `opencode.json`:

```json
{
  "plugin": ["ecc-universal"]
}
```

This loads the ECC OpenCode plugin module from npm:
- hook/event integrations
- bundled custom tools exported by the plugin

It does **not** auto-register the full ECC command/agent/instruction catalog in your project config. For the full OpenCode setup, either:
- run OpenCode inside this repository, or
- copy the relevant `.opencode/commands/`, `.opencode/prompts/`, `.opencode/instructions/`, and the `instructions`, `agent`, and `command` config entries into your own project

After installation, the `ecc-install` CLI is also available:

```bash
npx ecc-universal install typescript
```

### Option 2: Direct Use

Clone the repository and build the plugin **before** running OpenCode
inside it. The build is mandatory, not optional: `package.json`'s entry
point is the compiled `.opencode/dist/index.js`, which is not committed
to git, and (`prepack` only runs it automatically when publishing or
packing via npm — it does not help a plain clone).

```bash
git clone https://github.com/affaan-m/ECC
cd ECC
npm install                 # root dev dependencies (provides TypeScript)
npm run build:opencode      # compiles .opencode/dist + generated agents
npm run build:opencode:check  # optional: verify the compiled payload exists
opencode
```

If you also want to apply the ECC home install
(`node scripts/install-apply.js --target opencode --profile full`), the
same build must have run first so the compiled payload at
`.opencode/dist/` exists:

```bash
node scripts/build-opencode.js   # or: npm run build:opencode
node scripts/install-apply.js --target opencode --profile full
```

Without `.opencode/dist/index.js`, OpenCode may detect the slash commands
but skip plugin hooks and tools (behavior varies by OpenCode version;
the published-plugin entry in `index.ts` targets the OpenCode 2.x
definition loader). The installer fails fast with a pointer to the build
command if the build step is missing, and `build:opencode:check` reports
exactly which compiled artifacts are absent without writing anything.

## Features

### Agents (26)

| Agent | Description |
|-------|-------------|
| build | Primary coding agent for development work |
| planner | Implementation planning |
| architect | System design |
| code-reviewer | Code review |
| security-reviewer | Security analysis |
| tdd-guide | Test-driven development |
| build-error-resolver | Build error fixes |
| e2e-runner | E2E testing |
| doc-updater | Documentation |
| refactor-cleaner | Dead code cleanup |
| go-reviewer | Go code review |
| go-build-resolver | Go build errors |
| database-reviewer | Database optimization |
| docs-lookup | Documentation lookup via Context7 |
| harness-optimizer | Harness config tuning |
| java-reviewer | Java code review |
| java-build-resolver | Java build errors |
| kotlin-reviewer | Kotlin code review |
| kotlin-build-resolver | Kotlin build errors |
| loop-operator | Autonomous loop execution |
| php-reviewer | PHP code review |
| python-reviewer | Python code review |
| rust-reviewer | Rust code review |
| rust-build-resolver | Rust build errors |
| cpp-reviewer | C++ code review |
| cpp-build-resolver | C++ build errors |

### Commands (35)

| Command | Description |
|---------|-------------|
| `/plan` | Create implementation plan |
| `/tdd` | TDD workflow |
| `/code-review` | Review code changes |
| `/security` | Security review |
| `/build-fix` | Fix build errors |
| `/e2e` | E2E tests |
| `/refactor-clean` | Remove dead code |
| `/orchestrate` | Multi-agent workflow |
| `/learn` | Extract patterns |
| `/checkpoint` | Save progress |
| `/verify` | Verification loop |
| `/eval` | Evaluation |
| `/update-docs` | Update docs |
| `/update-codemaps` | Update codemaps |
| `/test-coverage` | Coverage analysis |
| `/setup-pm` | Package manager |
| `/go-review` | Go code review |
| `/go-test` | Go TDD |
| `/go-build` | Go build fix |
| `/skill-create` | Generate skills |
| `/instinct-status` | View instincts |
| `/instinct-import` | Import instincts |
| `/instinct-export` | Export instincts |
| `/evolve` | Cluster instincts |
| `/promote` | Promote project instincts |
| `/projects` | List known projects |
| `/harness-audit` | Deterministic harness audit scorecard |
| `/loop-start` | Start a managed autonomous loop |
| `/loop-status` | Inspect loop state and progress |
| `/model-route` | Recommend model tier for a task |
| `/quality-gate` | Formatter quality gate for a file |
| `/rust-build` | Fix Rust build errors |
| `/rust-review` | Rust code review |
| `/rust-test` | Rust TDD workflow |
| `/security-scan` | AgentShield security scan |

### Generated Agents

On top of the 26 prompt agents above, the build generates markdown agents
into `.opencode/agents/` for commands whose required agents are not
prompt-backed in `opencode.json` (for example `code-simplifier` for
`/review-pr`, `react-reviewer` for `/react-review`, the `gan-*` trio for
`/gan-build`). The source of truth is `manifests/opencode-agents.json`
(name + requiring command per entry); `scripts/build-opencode-agents.js`
converts each canonical `agents/<name>.md` at build time — that directory
is generated (gitignored) and is refreshed from scratch on every build,
so never edit `.opencode/agents/` by hand.

Publishing note: the root `package.json` is the only publish surface.
`.opencode/package.json` mirrors the entry point for OpenCode tooling;
run the root `build:opencode` (which also regenerates these agents)
before packing — `prepack` does this automatically.

Surface parity: `prompts/agents/*.txt` and the canonical-backed files in
`commands/` are generated from the canonical `agents/` and `commands/`
by `scripts/build-opencode-surface.js` (which also derives the `agent`
and `command` sections of `opencode.json`). The generated files are
committed, and CI fails on drift (`build:opencode:surface:check`) —
regenerate with `npm run build:opencode:surface` after editing a
canonical agent or command instead of editing `.opencode/prompts/` or
`.opencode/commands/` by hand. Legacy-shim-backed commands (`tdd`,
`e2e`, `verify`, `eval`, `orchestrate`) and the OpenCode-only `security`
command keep their committed bodies; their canonical skills still apply.

### Plugin Hooks

| Hook | Event | Purpose |
|------|-------|---------|
| Prettier | `file.edited` | Auto-format JS/TS |
| TypeScript | `tool.execute.after` | Check for type errors |
| console.log | `file.edited` | Warn about debug statements |
| Notification | `session.idle` | Desktop notification (cross-platform) |
| Tool reminders | `tool.execute.before` | Track writes and suggest review before pushing |
| Git Push Reminder | `tool.execute.before` | Remind to review before pushing |
| Doc File Warning | `tool.execute.before` | Warn about unnecessary documentation |
| Long Command Reminder | `tool.execute.before` | Remind about long-running commands |
| Session Context | `session.created` | Load project context |
| Console Log Audit | `session.idle` | Audit edited files for console.log |
| File Watcher | `file.watcher.updated` | Track file system changes |
| Todo Progress | `todo.updated` | Log task completion progress |
| Shell Environment | `shell.env` | Inject environment variables |
| Session Compacting | `experimental.session.compacting` | Preserve context across compaction |
| Permission Auto-Approve | `permission.ask` | Auto-approve safe operations |

The tool-before callbacks provide bookkeeping and advisory reminders. They do
not run ECC's canonical Bash guards or reject commands such as
`git commit --no-verify`. Native OpenCode permission rules remain the execution
boundary; configured native denies take precedence over ECC read suggestions.

### Custom Tools

| Tool | Description |
|------|-------------|
| run-tests | Run test suite with options |
| check-coverage | Analyze test coverage |
| security-audit | Security vulnerability scan |
| format-code | Detect formatter and return command |
| lint-check | Detect linter and return command |
| git-summary | Generate git summary with branch, status, and diff |
| changed-files | List files changed in session as a navigable tree |
| dependency-analyzer | Analyze dependencies for outdated, vulnerable, and unused packages |

## Hook Event Mapping

OpenCode's plugin system maps to Claude Code hooks:

| Claude Code | OpenCode |
|-------------|----------|
| PreToolUse | `tool.execute.before` |
| PostToolUse | `tool.execute.after` |
| Stop | `session.idle` |
| SessionStart | `session.created` |
| SessionEnd | `session.deleted` |

OpenCode has 20+ additional events not available in Claude Code.

### Hook Runtime Controls

OpenCode plugin hooks honor the same runtime controls used by Claude Code/Cursor:

```bash
export ECC_HOOK_PROFILE=standard
export ECC_DISABLED_HOOKS="pre:bash:tmux-reminder,post:edit:typecheck"
```

- `ECC_HOOK_PROFILE`: `minimal`, `standard` (default), `strict`
- `ECC_DISABLED_HOOKS`: comma-separated hook IDs to disable

## Skills

The default OpenCode config loads 11 curated ECC skills via the `instructions` array:

- coding-standards
- backend-patterns
- frontend-patterns
- frontend-slides
- security-review
- tdd-workflow
- strategic-compact
- eval-harness
- verification-loop
- api-design
- e2e-testing

Additional specialized skills are shipped in `skills/` but not loaded by default to keep OpenCode sessions lean:

- article-writing
- content-engine
- market-research
- investor-materials
- investor-outreach

## Configuration

Full configuration in `opencode.json`:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "instructions": [
    "skills/tdd-workflow/SKILL.md",
    "skills/security-review/SKILL.md"
  ],
  "agent": { /* 26 prompt agents + generated agents, see above */ },
  "command": { /* 35 commands */ }
}
```

The reference config intentionally leaves model selection to OpenCode. Connect a
provider and select a model in OpenCode; ECC's primary agent uses that global
selection, and its subagents inherit the invoking primary agent's model.

## License

MIT

Home-target installations keep `plugins/index.ts` inert even with hooks enabled.
The default plugin entry targets OpenCode 2.x. OpenCode 1.x's function-only
loader cannot load this entry; the retained named V1 factory is a migration
surface, not automatic V1 package compatibility.

OpenCode 2.x loads plugins by scanning every root-level file in a plugins
directory; it does **not** accept configured file paths — an entry like
`"./plugins/ecc-hooks.ts"` in the `plugin` array logs
"configured plugin path must be a directory" and is skipped, so the config ships
without any `plugin` entry and `plugins/ecc-hooks.ts` is discovered from the
directory. The barrel stays a distinct-id stub (`ecc-hooks-entry`) because
re-exporting the real definition from `index.ts` would register the id
`ecc-hooks` twice — once per discovered entry — and OpenCode marks every entry
after the first as failed (`Duplicate plugin ID`). The source and published
package barrel remain available for module imports; the package `./plugins`
subpath maps to the live `dist/plugins/ecc-hooks.js` entry point.
