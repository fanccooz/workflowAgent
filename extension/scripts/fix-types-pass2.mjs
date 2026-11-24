import fs from 'fs';
import path from 'path';

const root = path.resolve('src');
const files = [];

function walk(d) {
  for (const name of fs.readdirSync(d)) {
    const p = path.join(d, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p);
    else if (p.endsWith('.ts') && !p.endsWith('.d.ts')) files.push(p);
  }
}
walk(root);

function softenOptionalParams(params) {
  if (!params.trim()) return params;
  const parts = [];
  let cur = '';
  let depth = 0;
  for (const ch of params) {
    if ('([{'.includes(ch)) depth += 1;
    if (')]}'.includes(ch)) depth -= 1;
    if (ch === ',' && depth === 0) {
      parts.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  parts.push(cur);

  return parts
    .map((raw, index) => {
      let s = raw.trim();
      if (!s) return raw;
      // already optional or has default
      if (s.includes('?') || s.includes('=')) return raw;
      // keep first required-looking param required
      if (index === 0) return raw;
      // name: any -> name?: any
      const m = s.match(/^([_$A-Za-z][\w$]*)\s*:\s*any$/);
      if (m) return raw.replace(s, `${m[1]}?: any`);
      return raw;
    })
    .join(',');
}

function transform(src) {
  let out = src;

  // empty object / array literals that need types
  out = out.replace(/\bconst (\w+) = \{\};/g, 'const $1: Record<string, any> = {};');
  out = out.replace(/\blet (\w+) = \{\};/g, 'let $1: Record<string, any> = {};');
  out = out.replace(/\bconst (\w+) = \[\];/g, 'const $1: any[] = [];');
  out = out.replace(/\blet (\w+) = \[\];/g, 'let $1: any[] = [];');

  // error.message when error is unknown
  out = out.replace(
    /\berror\.message\b/g,
    '(error instanceof Error ? error.message : String(error))',
  );

  // function params: make 2nd+ `: any` optional
  out = out.replace(/(function\s+[A-Za-z_$][\w$]*\s*)\(([^)]*)\)/g, (_, pre, params) => {
    return `${pre}(${softenOptionalParams(params)})`;
  });

  return out;
}

let n = 0;
for (const f of files) {
  const before = fs.readFileSync(f, 'utf8');
  let after = transform(before);

  // habits.ts: missing root under window
  if (f.endsWith(`${path.sep}habits.ts`) && after.includes('root.__USER__') && !after.includes('const root')) {
    after = after.replace(
      'try {\n      const candidates = [\n        root.__USER__,',
      'try {\n      const root = window as any;\n      const candidates = [\n        root.__USER__,',
    );
  }

  if (after !== before) {
    fs.writeFileSync(f, after);
    n += 1;
    console.log('updated', path.relative(root, f));
  }
}
console.log('files changed', n);
