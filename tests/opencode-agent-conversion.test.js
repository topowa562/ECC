const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const yaml = require('js-yaml');
const { convertAgent, loadGeneratedAgentNames, buildOpencodeAgents } = require('../scripts/build-opencode-agents');

const cases = [
  ['comma-separated read-only tools', 'Read, Grep, Glob', 'deny', 'deny'],
  ['array with Edit', ['Read', 'Edit'], 'allow', 'deny'],
  ['comma-separated Write and Bash', 'Read, Write, Bash', 'allow', 'ask'],
  ['array with Bash and no edit tools', ['Read', 'Bash'], 'deny', 'ask'],
];

test('generated agent list comes from manifests/opencode-agents.json', () => {
  const names = loadGeneratedAgentNames();
  assert.equal(names.length, 19);
  assert.equal(new Set(names).size, names.length, 'generated agent names must be unique');
  for (const name of names) {
    const canonicalPath = path.join(__dirname, '..', 'agents', `${name}.md`);
    assert.ok(fs.existsSync(canonicalPath), `canonical agent missing for generated entry: ${name}`);
  }
});

test('generated agent manifest rejects path-shaped and duplicate names', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ecc-agent-manifest-'));
  try {
    const badPath = path.join(dir, 'bad.json');
    fs.writeFileSync(badPath, JSON.stringify({ agents: [{ name: '../evil' }] }));
    assert.throws(() => loadGeneratedAgentNames(badPath), /matching/);

    const dupPath = path.join(dir, 'dup.json');
    fs.writeFileSync(dupPath, JSON.stringify({ agents: [{ name: 'planner' }, { name: 'planner' }] }));
    assert.throws(() => loadGeneratedAgentNames(dupPath), /Duplicate/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('buildOpencodeAgents cleans stale outputs before writing', () => {
  const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ecc-opencode-agents-'));
  try {
    fs.writeFileSync(path.join(outputDir, 'stale-obsolete-agent.md'), 'obsolete\n');
    buildOpencodeAgents({ outputDir });
    assert.ok(!fs.existsSync(path.join(outputDir, 'stale-obsolete-agent.md')), 'stale agent file must be removed');
    const written = fs.readdirSync(outputDir).filter(file => file.endsWith('.md')).sort();
    assert.deepEqual(written, loadGeneratedAgentNames().map(name => `${name}.md`).sort());
  } finally {
    fs.rmSync(outputDir, { recursive: true, force: true });
  }
});

for (const [name, tools, edit, bash] of cases) {
  test(`converts OpenCode agent permissions for ${name}`, () => {
    const prompt = '## Review instructions\n\nKeep the original prompt.\n';
    const frontmatter = yaml.dump({
      description: 'Example reviewer',
      model: 'sonnet',
      tools,
    });
    const output = convertAgent(`---\n${frontmatter}---\n${prompt}`, 'example.md');
    const [, generatedFrontmatter, generatedPrompt] = output.split('---\n');

    assert.deepEqual(yaml.load(generatedFrontmatter), {
      description: 'Example reviewer',
      mode: 'subagent',
      permission: { edit, bash },
    });
    assert.equal(generatedPrompt, prompt);
  });
}
