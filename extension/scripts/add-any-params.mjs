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

function typeParams(paramList) {
  if (!paramList.trim()) return paramList;
  const parts = [];
  let cur = '';
  let depth = 0;
  for (const ch of paramList) {
    if (ch === '(' || ch === '[' || ch === '{') depth += 1;
    if (ch === ')' || ch === ']' || ch === '}') depth -= 1;
    if (ch === ',' && depth === 0) {
      parts.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  parts.push(cur);
  return parts
    .map((p) => {
      const raw = p;
      let s = p.trim();
      if (!s) return raw;
      if (s.startsWith('...')) {
        const rest = s.slice(3).trim();
        if (rest.includes(':')) return raw;
        const name = rest.replace(/\?$/, '');
        return raw.replace(s, `...${name}: any[]`);
      }
      if (s.includes(':')) return raw;
      if (s.startsWith('{') || s.startsWith('[')) return raw;
      const eq = s.indexOf('=');
      if (eq >= 0) {
        const name = s.slice(0, eq).trim().replace(/\?$/, '');
        const def = s.slice(eq);
        if (!/^[_$A-Za-z][_$A-Za-z0-9]*$/.test(name)) return raw;
        return raw.replace(s, `${name}: any${def}`);
      }
      const optional = s.endsWith('?');
      const name = optional ? s.slice(0, -1) : s;
      if (!/^[_$A-Za-z][_$A-Za-z0-9]*$/.test(name)) return raw;
      return raw.replace(s, `${name}${optional ? '?' : ''}: any`);
    })
    .join(',');
}

function transform(src) {
  let out = src;
  out = out.replace(/catch\s*\(\s*([A-Za-z_$][\w$]*)\s*\)/g, 'catch ($1: unknown)');
  out = out.replace(/(function\s+[A-Za-z_$][\w$]*\s*)\(([^)]*)\)/g, (_, pre, params) => {
    return `${pre}(${typeParams(params)})`;
  });
  out = out.replace(/(=\s*(?:async\s*)?\()\s*([^)=]*?)\s*\)\s*=>/g, (_, pre, params) => {
    return `${pre}${typeParams(params)}) =>`;
  });
  // callbacks: .map((a, b) => / forEach((x) =>  — skip if already has ':'
  out = out.replace(/\(([A-Za-z_$][\w$]*(?:\s*,\s*[A-Za-z_$][\w$]*)*)\)\s*=>/g, (m, params) => {
    if (params.includes(':')) return m;
    return `(${typeParams(params)}) =>`;
  });
  return out;
}

let changed = 0;
for (const f of files) {
  const before = fs.readFileSync(f, 'utf8');
  const after = transform(before);
  if (after !== before) {
    fs.writeFileSync(f, after);
    changed += 1;
    console.log('updated', path.relative(root, f));
  }
}
console.log('files changed', changed);
