import fs from 'fs';
import path from 'path';
import os from 'os';
import yaml from 'js-yaml';
import { ConfigSchema, type Config } from './types.js';


function findRepoRoot(startDir: string): string {
  let dir = startDir;
  while (dir !== path.parse(dir).root) {
    if (fs.existsSync(path.join(dir, '.lv.yaml'))) return dir;
    dir = path.dirname(dir);
  }
  throw new Error('.lv.yaml not found. Run lv from inside a repo with a .lv.yaml config file.');
}

function readYamlFile(filePath: string): Record<string, unknown> {
  if (!fs.existsSync(filePath)) return {};
  const content = fs.readFileSync(filePath, 'utf-8');
  return (yaml.load(content) as Record<string, unknown>) ?? {};
}

export function loadConfig(): Config {
  const repoRoot = findRepoRoot(process.cwd());

  const repoConfig = readYamlFile(path.join(repoRoot, '.lv.yaml'));
  const localConfig = readYamlFile(path.join(repoRoot, '.lv.local.yaml'));

  // Env vars (uppercased key) take priority over local file values.
  const envOverrides = Object.fromEntries(
    Object.keys(localConfig)
      .filter((k) => process.env[k.toUpperCase()] !== undefined)
      .map((k) => [k, process.env[k.toUpperCase()]]),
  );

  const merged = { ...repoConfig, ...localConfig, ...envOverrides };

  const result = ConfigSchema.safeParse(merged);
  if (!result.success) {
    const problems = result.error.issues
      .map((i) => (i.code === 'custom' ? i.message : `${i.path.join('.')} (${i.message})`))
      .join('; ');
    throw new Error(`Config invalid — missing or wrong fields: ${problems}`);
  }

  // Bridge string config values into process.env (uppercase key) so Mastra and
  // other SDKs can find them. Convention: yaml key = env var name lowercased.
  for (const [key, value] of Object.entries(result.data)) {
    const envKey = key.toUpperCase();
    if (typeof value === 'string' && !process.env[envKey]) process.env[envKey] = value;
  }

  return result.data;
}

export function getRepoRoot(): string {
  return findRepoRoot(process.cwd());
}

/** `changeId` is a ticket ID for ticket-based starts, or a slug for description-based ones. */
export function getChangesDir(repoRoot: string, changeId: string): string {
  return path.join(repoRoot, 'docs', 'changes', changeId);
}

export function getFeaturesDir(repoRoot: string): string {
  return path.join(repoRoot, 'docs', 'features');
}

export function getFeatureDir(repoRoot: string, featureId: string): string {
  return path.join(repoRoot, 'docs', 'features', featureId);
}

export function getModelForStep(config: Config, step: 'bootstrap'): string {
  return config.models?.[step] ?? config.model;
}

export function isTracingEnabled(config: Config): boolean {
  return config.tracing?.enabled ?? true;
}

/** Path to the shared Mastra/LibSQL db file, creating its parent dir if needed. */
export function getLvDbPath(): string {
  const dbPath = path.join(os.homedir(), '.config', 'lv', 'lv.db');
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  return dbPath;
}
