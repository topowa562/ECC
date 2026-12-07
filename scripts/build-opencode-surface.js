#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const yaml = require('js-yaml');
const { parseFrontmatter } = require('./lib/frontmatter');

// Commands with no canonical commands/<name>.md and no legacy shim whose
// committed OpenCode body is the maintained surface.
const OPENCODE_ONLY_COMMANDS = new Set(['security']);

const repoRoot = path.resolve(__dirname, '..');

// Canonical agent tools (Claude-style names) -> OpenCode tool toggles.
// Order here is the order keys are written into opencode.json.
const TOOL_NAME_MAP = [
  ['Read', 'read'],
  ['Grep', 'grep'],
  ['Glob', 'glob'],
  ['Write', 'write'],
  ['Edit', 'edit'],
  ['Bash', 'bash'],
];

function normalizeBody(body) {
  const stripped = body.replace(/^(?:\r?\n)+/, '');
  return stripped.endsWith('\n') ? stripped : `${stripped}\n`;
}

function deriveTools(canonicalTools) {
  const rawTools = Array.isArray(canonicalTools)
    ? canonicalTools
    : String(canonicalTools ?? '').split(',');
  const tools = new Set(rawTools.map(tool => String(tool).trim().toLowerCase()));
  const derived = {};
  for (const [canonicalName, opencodeName] of TOOL_NAME_MAP) {
    // Explicit false (not omitted) for ungranted tools: omission semantics
    // depend on the loader, an explicit deny never widens permissions.
    derived[opencodeName] = tools.has(canonicalName.toLowerCase());
  }
  return derived;
}

function readTextIfExists(absolutePath) {
  return fs.existsSync(absolutePath) ? fs.readFileSync(absolutePath, 'utf8') : null;
}

function collectSurface(rootDir) {
  const opencodeDir = path.join(rootDir, '.opencode');
  const configPath = path.join(opencodeDir, 'opencode.json');
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));

  // Prompt-backed agents: every opencode.json agent with a prompts file ref.
  const promptAgentNames = Object.entries(config.agent ?? {})
    .filter(([, entry]) => typeof entry?.prompt === 'string' && entry.prompt.includes('prompts/agents/'))
    .map(([name]) => name);

  // Command surface: opencode.json registrations are the source of truth.
  // To add a command, register it there first; stray files left in
  // .opencode/commands/ are orphans (reported by --check, removed on write).
  const commandNames = Object.keys(config.command ?? {});

  const generated = new Map();

  // Prompts: canonical agent body verbatim (frontmatter stripped), which
  // preserves canonical-only sections such as the Prompt Defense Baseline.
  for (const name of promptAgentNames) {
    const canonicalSource = fs.readFileSync(path.join(rootDir, 'agents', `${name}.md`), 'utf8');
    const { body } = parseFrontmatter(canonicalSource);
    generated.set(path.join('.opencode', 'prompts', 'agents', `${name}.txt`), normalizeBody(body));
  }

  const commandMeta = new Map();
  for (const name of commandNames) {
    const { relativePath, content, meta, hasArgumentsPlaceholder } = collectCommand(rootDir, config, name);
    commandMeta.set(name, { ...meta, hasArgumentsPlaceholder });
    generated.set(relativePath, content);
  }

  const nextConfig = rebuildConfig(config, rootDir, promptAgentNames, commandNames, commandMeta);
  generated.set(path.join('.opencode', 'opencode.json'), `${JSON.stringify(nextConfig, null, 2)}\n`);

  return generated;
}

// Commands: body from the canonical command when one exists. Legacy-shim
// backed commands (no canonical commands/<name>.md) and OpenCode-only
// commands keep their existing committed body; only their frontmatter
// metadata is normalized. Metadata precedence: existing OpenCode file
// frontmatter, then the current opencode.json entry, then canonical.
function collectCommand(rootDir, config, name) {
  const relativePath = path.join('.opencode', 'commands', `${name}.md`);
  const existingSource = readTextIfExists(path.join(rootDir, relativePath));
  const existing = existingSource === null ? { data: {}, body: '' } : parseFrontmatter(existingSource);
  const configEntry = config.command?.[name] ?? {};
  const canonicalSource = readTextIfExists(path.join(rootDir, 'commands', `${name}.md`));
  const canonical = canonicalSource === null ? null : parseFrontmatter(canonicalSource);

  const meta = {
    description: configEntry.description ?? existing.data.description ?? canonical?.data.description ?? name,
  };
  const agent = existing.data.agent ?? configEntry.agent;
  if (agent) meta.agent = agent;
  const subtask = existing.data.subtask ?? configEntry.subtask;
  if (subtask === true) meta.subtask = true;
  const subagent = existing.data.subagent ?? configEntry.subagent;
  if (typeof subagent === 'string') meta.subagent = subagent;

  let body;
  if (canonical) {
    body = canonical.body;
  } else if (
    OPENCODE_ONLY_COMMANDS.has(name)
    || readTextIfExists(path.join(rootDir, 'legacy-command-shims', 'commands', `${name}.md`)) !== null
  ) {
    body = existing.body;
  } else {
    throw new Error(
      `Canonical command missing for OpenCode command /${name}: expected commands/${name}.md, `
      + 'a legacy-command-shims entry, or an OPENCODE_ONLY_COMMANDS allowlist entry'
    );
  }

  return {
    relativePath,
    meta,
    hasArgumentsPlaceholder: /\$ARGUMENTS|\$\d/.test(body),
    content: `---\n${yaml.dump(meta)}---\n\n${normalizeBody(body)}`,
  };
}

// opencode.json: agent descriptions/tools derived from canonical agents,
// command entries rebuilt from metadata. Templates use a bare {file:}
// reference when the body already carries $ARGUMENTS (appending it again
// would double-inject), and append $ARGUMENTS otherwise.
function rebuildConfig(config, rootDir, promptAgentNames, commandNames, commandMeta) {
  const nextConfig = JSON.parse(JSON.stringify(config));
  for (const name of promptAgentNames) {
    const canonicalSource = fs.readFileSync(path.join(rootDir, 'agents', `${name}.md`), 'utf8');
    const { data } = parseFrontmatter(canonicalSource);
    const tools = data.tools !== undefined ? deriveTools(data.tools) : nextConfig.agent[name].tools;
    // Spread preserves unknown/future fields (model, temperature, ...);
    // only the generator-owned fields are overwritten.
    nextConfig.agent[name] = {
      ...nextConfig.agent[name],
      description: data.description ?? nextConfig.agent[name].description,
      mode: 'subagent',
      prompt: `{file:prompts/agents/${name}.txt}`,
      tools,
    };
  }
  const previousCommands = nextConfig.command ?? {};
  nextConfig.command = {};
  for (const name of commandNames) {
    const meta = commandMeta.get(name);
    // Guarantee argument delivery on every runtime: when the body has no
    // $ARGUMENTS/positional placeholder, append it in the template (the
    // no-placeholder append fallback is not available on all versions).
    const template = meta.hasArgumentsPlaceholder
      ? `{file:commands/${name}.md}`
      : `{file:commands/${name}.md}\n\n$ARGUMENTS`;
    nextConfig.command[name] = {
      ...previousCommands[name],
      description: meta.description,
      template,
      ...(meta.agent ? { agent: meta.agent } : {}),
      ...(meta.subtask === true ? { subtask: true } : {}),
      ...(meta.subagent ? { subagent: meta.subagent } : {}),
    };
  }
  return nextConfig;
}

function findOrphanSurfaceFiles(root, generated) {
  const orphanDirs = [
    { dir: path.join('.opencode', 'prompts', 'agents'), extension: '.txt' },
    { dir: path.join('.opencode', 'commands'), extension: '.md' },
  ];
  const orphans = [];
  for (const { dir, extension } of orphanDirs) {
    const absoluteDir = path.join(root, dir);
    if (!fs.existsSync(absoluteDir)) continue;
    for (const file of fs.readdirSync(absoluteDir)) {
      if (!file.endsWith(extension)) continue;
      const relativePath = path.join(dir, file);
      if (!generated.has(relativePath)) orphans.push(relativePath);
    }
  }
  return orphans.sort();
}

function buildSurface({ rootDir: root = repoRoot, check = false } = {}) {
  const generated = collectSurface(root);
  const orphans = findOrphanSurfaceFiles(root, generated);
  const driftedPaths = [];
  for (const [relativePath, content] of generated) {
    if (readTextIfExists(path.join(root, relativePath)) !== content) {
      driftedPaths.push(relativePath);
    }
  }
  driftedPaths.push(...orphans);
  driftedPaths.sort();

  let removedPaths = [];
  if (!check) {
    for (const [relativePath, content] of generated) {
      const absolutePath = path.join(root, relativePath);
      fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
      fs.writeFileSync(absolutePath, content);
    }
    for (const relativePath of orphans) {
      fs.rmSync(path.join(root, relativePath), { force: true });
    }
    removedPaths = orphans;
  }

  return {
    driftedPaths,
    writtenPaths: check ? [] : [...generated.keys()].sort(),
    removedPaths,
  };
}

function main(argv = process.argv.slice(2)) {
  const check = argv.includes('--check');
  const { driftedPaths, writtenPaths } = buildSurface({ check });
  if (check) {
    if (driftedPaths.length > 0) {
      console.error(`OpenCode surface drift detected:\n${driftedPaths.map(p => `  - ${p}`).join('\n')}`);
      console.error('Run: node scripts/build-opencode-surface.js');
      process.exitCode = 1;
    } else {
      console.log('OpenCode surface is in sync with canonical agents/commands.');
    }
    return;
  }
  console.log(`Wrote ${writtenPaths.length} OpenCode surface files.`);
}

if (require.main === module) {
  main();
}

module.exports = { buildSurface, collectSurface, parseFrontmatter, deriveTools };
