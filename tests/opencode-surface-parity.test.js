const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { buildSurface, deriveTools } = require('../scripts/build-opencode-surface');
const { parseFrontmatter } = require('../scripts/lib/frontmatter');

const repoRoot = path.resolve(__dirname, '..');

function writeFixtureFile(root, relativePath, content) {
  const absolutePath = path.join(root, relativePath);
  fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
  fs.writeFileSync(absolutePath, content);
}

function makeFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ecc-opencode-surface-'));
  writeFixtureFile(root, path.join('agents', 'planner.md'), [
    '---',
    'name: planner',
    'description: Canonical planner description',
    'tools: Read, Grep, Glob',
    'model: opus',
    '---',
    '',
    '## Prompt Defense Baseline',
    '',
    'Canonical baseline marker.',
    '',
    'You are the canonical planner body.',
    '',
  ].join('\n'));
  writeFixtureFile(root, path.join('commands', 'plan.md'), [
    '---',
    'description: Very long canonical command description that OpenCode should not inherit verbatim',
    'argument-hint: "[feature]"',
    '---',
    '',
    '# Plan Command',
    '',
    'Canonical plan body with $ARGUMENTS placeholder.',
    '',
  ].join('\n'));
  writeFixtureFile(root, path.join('commands', 'review.md'), [
    '---',
    'description: Canonical review description',
    '---',
    '',
    '# Review Command',
    '',
    'Review the change described by the user.',
    '',
  ].join('\n'));
  writeFixtureFile(root, path.join('.opencode', 'opencode.json'), `${JSON.stringify({
    agent: {
      build: { description: 'Primary', mode: 'primary' },
      planner: {
        description: 'Stale planner description',
        mode: 'subagent',
        prompt: '{file:prompts/agents/planner.txt}',
        tools: { read: true, bash: true },
      },
    },
    command: {
      plan: {
        description: 'Short plan',
        template: '{file:commands/plan.md}\n\n$ARGUMENTS',
        agent: 'planner',
        subtask: true,
      },
      review: {
        description: 'Review code',
        template: '{file:commands/review.md}\n\n$ARGUMENTS',
        agent: 'planner',
      },
    },
  }, null, 2)}\n`);
  writeFixtureFile(root, path.join('.opencode', 'prompts', 'agents', 'planner.txt'), 'stale prompt\n');
  writeFixtureFile(root, path.join('.opencode', 'prompts', 'agents', 'ghost.txt'), 'orphan prompt\n');
  writeFixtureFile(root, path.join('.opencode', 'commands', 'plan.md'), 'stale command\n');
  writeFixtureFile(root, path.join('.opencode', 'commands', 'review.md'), 'stale review\n');
  writeFixtureFile(root, path.join('.opencode', 'commands', 'ghost.md'), 'orphan command\n');
  return root;
}

test('surface generator derives prompts, commands and opencode.json from canonical sources', () => {
  const root = makeFixture();
  try {
    const result = buildSurface({ rootDir: root });
    assert.deepEqual(result.driftedPaths, [
      path.join('.opencode', 'commands', 'ghost.md'),
      path.join('.opencode', 'commands', 'plan.md'),
      path.join('.opencode', 'commands', 'review.md'),
      path.join('.opencode', 'opencode.json'),
      path.join('.opencode', 'prompts', 'agents', 'ghost.txt'),
      path.join('.opencode', 'prompts', 'agents', 'planner.txt'),
    ]);
    assert.deepEqual(result.removedPaths, [
      path.join('.opencode', 'commands', 'ghost.md'),
      path.join('.opencode', 'prompts', 'agents', 'ghost.txt'),
    ]);
    assert.ok(!fs.existsSync(path.join(root, '.opencode', 'commands', 'ghost.md')), 'orphan command removed');
    assert.ok(!fs.existsSync(path.join(root, '.opencode', 'prompts', 'agents', 'ghost.txt')), 'orphan prompt removed');

    const prompt = fs.readFileSync(path.join(root, '.opencode', 'prompts', 'agents', 'planner.txt'), 'utf8');
    assert.ok(prompt.startsWith('## Prompt Defense Baseline'), 'prompt must keep the canonical baseline');
    assert.ok(prompt.includes('You are the canonical planner body.'));

    const command = fs.readFileSync(path.join(root, '.opencode', 'commands', 'plan.md'), 'utf8');
    assert.ok(command.includes('Canonical plan body with $ARGUMENTS placeholder.'));
    assert.ok(!command.includes('Very long canonical command description'), 'short OpenCode description is preserved');
    assert.ok(command.includes('agent: planner'));

    const config = JSON.parse(fs.readFileSync(path.join(root, '.opencode', 'opencode.json'), 'utf8'));
    assert.equal(config.agent.planner.description, 'Canonical planner description');
    assert.deepEqual(config.agent.planner.tools, {
      read: true, grep: true, glob: true, write: false, edit: false, bash: false,
    });
    assert.equal(config.command.plan.template, '{file:commands/plan.md}');
    assert.equal(config.command.plan.description, 'Short plan');
    assert.equal(config.command.plan.agent, 'planner');
    assert.equal(config.command.plan.subtask, true);
    // /review body has no placeholder, so the template must append
    // $ARGUMENTS explicitly to guarantee delivery on every runtime.
    assert.equal(config.command.review.template, '{file:commands/review.md}\n\n$ARGUMENTS');
    // Untouched sections survive regeneration.
    assert.deepEqual(config.agent.build, { description: 'Primary', mode: 'primary' });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('surface generator check mode reports drift without writing', () => {
  const root = makeFixture();
  try {
    const before = fs.readFileSync(path.join(root, '.opencode', 'prompts', 'agents', 'planner.txt'), 'utf8');
    const drift = buildSurface({ rootDir: root, check: true });
    assert.ok(drift.driftedPaths.length > 0);
    assert.equal(
      fs.readFileSync(path.join(root, '.opencode', 'prompts', 'agents', 'planner.txt'), 'utf8'),
      before,
      'check mode must not write'
    );

    buildSurface({ rootDir: root });
    assert.deepEqual(buildSurface({ rootDir: root, check: true }).driftedPaths, []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('committed OpenCode surface matches canonical sources (no drift)', () => {
  const result = buildSurface({ rootDir: repoRoot, check: true });
  assert.deepEqual(
    result.driftedPaths,
    [],
    `OpenCode surface drift detected (run: node scripts/build-opencode-surface.js):\n${result.driftedPaths.join('\n')}`
  );

  // Every registered command must actually deliver $ARGUMENTS: either the
  // template appends it, or the generated body carries a placeholder.
  const config = JSON.parse(fs.readFileSync(path.join(repoRoot, '.opencode', 'opencode.json'), 'utf8'));
  for (const [name, entry] of Object.entries(config.command)) {
    const body = fs.readFileSync(path.join(repoRoot, '.opencode', 'commands', `${name}.md`), 'utf8');
    assert.ok(
      entry.template.includes('$ARGUMENTS') || /\$ARGUMENTS|\$\d/.test(body),
      `command /${name} would drop its arguments on runtimes without the append fallback`
    );
  }
});

test('deriveTools handles array, lowercase and MCP-tool inputs', () => {
  assert.deepEqual(deriveTools(['read', 'BASH', 'Grep']), {
    read: true, grep: true, glob: false, write: false, edit: false, bash: true,
  });
  assert.deepEqual(deriveTools('mcp__server__tool'), {
    read: false, grep: false, glob: false, write: false, edit: false, bash: false,
  });
});

test('shared frontmatter parser tolerates BOM, CRLF and EOF delimiter', () => {
  const parsed = parseFrontmatter('\uFEFF---\r\nname: sample\r\n---');
  assert.deepEqual(parsed.data, { name: 'sample' });
  assert.equal(parsed.body, '');
  assert.equal(parsed.hasFrontmatter, true);

  const withBody = parseFrontmatter('---\r\nname: sample\r\n---\r\n\r\nBody line\r\n');
  assert.equal(withBody.body, '\r\nBody line\r\n');
});

test('shim-backed OpenCode commands point at existing canonical skills', () => {
  const surface = JSON.parse(fs.readFileSync(path.join(repoRoot, '.opencode', 'opencode.json'), 'utf8'));
  const commandNames = Object.keys(surface.command);
  for (const name of commandNames) {
    const shimPath = path.join(repoRoot, 'legacy-command-shims', 'commands', `${name}.md`);
    const canonicalPath = path.join(repoRoot, 'commands', `${name}.md`);
    if (fs.existsSync(canonicalPath) || !fs.existsSync(shimPath)) continue;
    const shim = fs.readFileSync(shimPath, 'utf8');
    const skillMatch = shim.match(/skills\/([a-z0-9-]+)\/SKILL\.md/);
    assert.ok(skillMatch, `shim-backed command /${name} should name a canonical skill`);
    assert.ok(
      fs.existsSync(path.join(repoRoot, 'skills', skillMatch[1], 'SKILL.md')),
      `skill for shim-backed command /${name} must exist: ${skillMatch[1]}`
    );
  }
});
