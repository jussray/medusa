import { readFile } from 'node:fs/promises';

const files = process.argv.slice(2);
if (!files.length) {
  throw Error('USAGE: node tools/validate-skills.mjs <SKILL.md> ...');
}

for (const file of files) {
  const text = await readFile(file, 'utf8');
  if (!text.startsWith('---\n')) throw Error(`${file}: missing frontmatter`);
  const end = text.indexOf('\n---\n', 4);
  if (end < 0) throw Error(`${file}: unterminated frontmatter`);

  const front = text.slice(4, end).split('\n');
  const name = front.find((line) => /^name:\s*/.test(line))?.replace(/^name:\s*/, '').trim();
  const description = front.find((line) => /^description:\s*/.test(line))?.replace(/^description:\s*/, '').trim();

  if (!name || !description || description.includes('[TODO')) {
    throw Error(`${file}: incomplete metadata`);
  }
  if (text.includes('[TODO')) throw Error(`${file}: TODO remains`);
  console.log(`${file}: valid`);
}
