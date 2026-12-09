'use strict';

const MAX_SNIPPETS = 200;

/** Parses the Preferences text: one `;trigger = expansion` per line, `\n` in an expansion is a
 * line break. Returns a null-prototype map; bad lines are skipped, never thrown on. */
function parseSnippets(text) {
  const map = Object.create(null);
  let count = 0;
  for (const line of String(text || '').split('\n')) {
    const m = /^\s*;(\w{1,32})\s*=\s*(.+?)\s*$/.exec(line);
    if (!m || count >= MAX_SNIPPETS) continue;
    map[m[1]] = m[2].replace(/\\n/g, '\n');
    count += 1;
  }
  return map;
}

module.exports = { parseSnippets };
