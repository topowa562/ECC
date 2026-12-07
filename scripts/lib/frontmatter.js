const yaml = require('js-yaml');

// Shared frontmatter parser for the OpenCode generators (agents + surface).
// Tolerates a UTF-8 BOM, trailing spaces on the delimiter lines, CRLF, and a
// closing delimiter at EOF with no trailing newline. With `required: true`
// a missing frontmatter block is a hard error instead of silently treating
// the whole file (frontmatter included) as the body.
function parseFrontmatter(source, { required = false, sourcePath } = {}) {
  const text = String(source).replace(/^\uFEFF/, '');
  const match = text.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n([\s\S]*))?$/);
  if (!match) {
    if (required) {
      throw new Error(`Expected YAML frontmatter in ${sourcePath ?? '<unknown file>'}`);
    }
    return { data: {}, body: text, hasFrontmatter: false };
  }
  return { data: yaml.load(match[1]) || {}, body: match[2] ?? '', hasFrontmatter: true };
}

module.exports = { parseFrontmatter };
