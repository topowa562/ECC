const fs = require('node:fs');
const path = require('node:path');
const yaml = require('js-yaml');
const { parseFrontmatter } = require('./lib/frontmatter');

const repoRoot = path.resolve(__dirname, '..');
const defaultOutputDir = path.join(repoRoot, '.opencode', 'agents');
const manifestPath = path.join(repoRoot, 'manifests', 'opencode-agents.json');

// Generated agents are the canonical agents required by installed OpenCode
// commands that are NOT prompt-backed in .opencode/opencode.json (those 26
// prompts are a separate curated surface). The source of truth for the list
// is manifests/opencode-agents.json — update it there, with the requiring
// command(s), whenever a command gains a required agent.
function loadGeneratedAgentNames(manifestSourcePath = manifestPath) {
  const manifest = JSON.parse(fs.readFileSync(manifestSourcePath, 'utf8'));
  if (!manifest || !Array.isArray(manifest.agents)) {
    throw new Error(`Expected an "agents" array in ${manifestSourcePath}`);
  }
  const names = manifest.agents.map(entry => {
    if (!entry || typeof entry.name !== 'string' || !/^[a-z0-9-]+$/.test(entry.name)) {
      throw new Error(
        `Every generated-agent entry in ${manifestSourcePath} needs a "name" matching /^[a-z0-9-]+$/`
      );
    }
    if (
      entry.requiredBy !== undefined
      && (!Array.isArray(entry.requiredBy) || entry.requiredBy.some(cmd => typeof cmd !== 'string'))
    ) {
      throw new Error(`"requiredBy" in ${manifestSourcePath} must be an array of command strings`);
    }
    return entry.name;
  });
  if (new Set(names).size !== names.length) {
    throw new Error(`Duplicate generated-agent names in ${manifestSourcePath}`);
  }
  return names;
}

function convertAgent(source, sourcePath) {
  const { data: agent, body: prompt } = parseFrontmatter(source, { required: true, sourcePath });
  const tools = Array.isArray(agent.tools)
    ? agent.tools
    : String(agent.tools ?? '').split(',').map(tool => tool.trim());

  // `model` is intentionally dropped: OpenCode sessions inherit the invoking
  // primary agent's model (see .opencode/README.md, "Configuration").
  const definition = {
    description: agent.description,
    mode: 'subagent',
    permission: {
      edit: tools.includes('Edit') || tools.includes('Write') ? 'allow' : 'deny',
      bash: tools.includes('Bash') ? 'ask' : 'deny',
    },
  };

  return `---\n${yaml.dump(definition)}---\n${prompt}`;
}

function buildOpencodeAgents({ outputDir = defaultOutputDir } = {}) {
  const agentNames = loadGeneratedAgentNames();

  // Convert every input in memory BEFORE touching the output directory: a
  // malformed or missing canonical agent must never leave a partial tree.
  const converted = agentNames.map(name => {
    const sourcePath = path.join(repoRoot, 'agents', `${name}.md`);
    const source = fs.readFileSync(sourcePath, 'utf8');
    return { name, output: convertAgent(source, sourcePath) };
  });

  // Clean next so renamed/removed agents never leave stale outputs behind.
  fs.rmSync(outputDir, { recursive: true, force: true });
  fs.mkdirSync(outputDir, { recursive: true });

  for (const { name, output } of converted) {
    fs.writeFileSync(path.join(outputDir, `${name}.md`), output);
  }
}

module.exports = { buildOpencodeAgents, convertAgent, loadGeneratedAgentNames };
