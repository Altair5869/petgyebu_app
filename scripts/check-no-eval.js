// Fails the Apps in Toss build when the web bundle still contains eval() or new Function(), which
// the Apps in Toss review rejects ("외부 코드를 실행하는 eval").
const fs = require('fs');
const path = require('path');

const root = process.argv[2] ?? 'dist';
const pattern = /\beval\s*\(|new\s+Function\s*\(/g;
const hits = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(file);
    else if (file.endsWith('.js') || file.endsWith('.html')) {
      const text = fs.readFileSync(file, 'utf8');
      for (const match of text.matchAll(pattern)) {
        hits.push(`${file}: …${text.slice(Math.max(0, match.index - 60), match.index + 40)}…`);
      }
    }
  }
}

walk(root);
if (hits.length > 0) {
  console.error(`eval/new Function found in the web bundle (${hits.length}):\n${hits.join('\n')}`);
  process.exit(1);
}
console.log(`no eval/new Function in ${root}`);
