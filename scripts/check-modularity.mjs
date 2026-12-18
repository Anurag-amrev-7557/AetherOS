import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const roots = ['apps/web/src', 'apps/worker/src', 'packages/shared/src'];
const sourceExtensions = new Set(['.ts', '.tsx']);
const hotspots = [];
const violations = [];
const publicBarrelViolations = [];
const highRiskSourceViolations = [];
const cycles = [];
let sourceFileCount = 0;
const graph = new Map();

function normalizeImport(importer, specifier) {
  if (specifier.startsWith('@/')) {
    return path.resolve('apps/web/src', specifier.slice(2));
  }
  if (specifier.startsWith('.')) {
    return path.resolve(path.dirname(importer), specifier);
  }
  return null;
}

async function resolveSourceTarget(base) {
  for (const candidate of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
  ]) {
    try {
      await readFile(candidate, 'utf8');
      return candidate;
    } catch {}
  }
  return null;
}

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(fullPath));
    else if (sourceExtensions.has(path.extname(entry.name))) files.push(fullPath);
  }
  return files;
}

for (const root of roots) {
  for (const file of await walk(root)) {
    sourceFileCount++;
    sourceFileCount++;
    const content = await readFile(file, 'utf8');
    const lineCount = content.split(/\r?\n/).length;
    if (lineCount > 850) hotspots.push({ file, lineCount });

    if (root === 'apps/web/src') {
      if (
        file.includes('/core/') &&
        !file.endsWith('/core/shell/AppShell.tsx') &&
        content.includes('@/lenses/')
      ) {
        violations.push(`${file}: core module must not import lens modules`);
      }
      const dependencies = [];
      for (const match of content.matchAll(/(?:from\s+|import\s*\()['"]([^'"]+)['"]/g)) {
        const base = normalizeImport(file, match[1]);
        if (!base) continue;
        const resolved = await resolveSourceTarget(base);
        if (resolved) dependencies.push(path.normalize(resolved));
      }
      graph.set(path.normalize(file), dependencies);
      if (file.includes('/lenses/') && content.includes('/core/db/hooks')) {
        violations.push(`${file}: use public core/db barrel instead of hooks internals`);
      }
    }
    if (
      root === 'apps/worker/src' &&
      file.includes('/routes/') &&
      /\.\.\/services\/(?!index)/.test(content)
    ) {
      publicBarrelViolations.push(
        `${file}: worker routes should import services through the services barrel`,
      );
    }
    if (
      root === 'apps/worker/src' &&
      !file.endsWith('/config/environment.ts') &&
      /process\.env/.test(content)
    ) {
      highRiskSourceViolations.push(
        `${file}: use the worker environment module instead of process.env`,
      );
    }
    if (
      root === 'apps/web/src' &&
      !file.endsWith('/core/config/environment.ts') &&
      /import\.meta\.env/.test(content)
    ) {
      highRiskSourceViolations.push(
        `${file}: use the web environment module instead of import.meta.env`,
      );
    }
  }
}

console.log('Modularity report');
console.log(`- ${sourceFileCount} source modules`);
const state = new Map();
const stack = [];

function visit(file) {
  const status = state.get(file) ?? 0;
  if (status === 2) return;
  if (status === 1) {
    const start = stack.indexOf(file);
    if (start >= 0) cycles.push(stack.slice(start).concat(file).join(' -> '));
    return;
  }
  state.set(file, 1);
  stack.push(file);
  for (const dependency of graph.get(file) ?? []) visit(dependency);
  stack.pop();
  state.set(file, 2);
}

for (const file of graph.keys()) visit(file);
for (const cycle of [...new Set(cycles)]) {
  console.error(`ERROR: module cycle: ${cycle}`);
}
for (const hotspot of hotspots.sort((a, b) => b.lineCount - a.lineCount)) {
  console.log(`- ${hotspot.lineCount} lines: ${hotspot.file}`);
}
if (
  violations.length +
    publicBarrelViolations.length +
    highRiskSourceViolations.length +
    cycles.length >
  0
) {
  for (const violation of violations) console.error(`ERROR: ${violation}`);
  for (const violation of publicBarrelViolations) console.error(`ERROR: ${violation}`);
  for (const violation of highRiskSourceViolations) console.error(`ERROR: ${violation}`);
  process.exit(1);
}
