import type { Config } from '../../types.js';
import type { JiraCredentials } from '../../tools/jira.js';

/** Thrown when Jira settings/credentials are missing. `missing` names every absent setting. */
export class JiraConfigError extends Error {
  constructor(public readonly missing: string[]) {
    super(`Jira is not fully configured — missing: ${missing.join(', ')}`);
    this.name = 'JiraConfigError';
  }
}

/** Thrown for any non-2xx Jira response. Never contains credentials. */
export class JiraApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(`Jira API ${status}: ${message}`);
    this.name = 'JiraApiError';
  }
}

export interface JiraAuth {
  /** Base URL without a trailing slash. */
  baseUrl: string;
  /** REST API version: 3 for Jira Cloud, 2 for Server/Data Center. */
  apiVersion: 2 | 3;
  /** Ready-to-send headers (Authorization, Accept). Never log these. */
  headers: Record<string, string>;
}

/** True when a `jira:` block exists in config (credentials are checked by `resolveJiraAuth`). */
export function isJiraConfigured(config: Config): boolean {
  return config.jira !== undefined;
}

/**
 * Resolves base URL, API version and auth headers from config (+ `JIRA_EMAIL`/`JIRA_API_TOKEN`
 * env fallback). Cloud: Basic email:token. Server/DC: Bearer PAT (email not needed).
 * Throws `JiraConfigError` listing every missing setting.
 */
export function resolveJiraAuth(config: Config): JiraAuth {
  const jira = config.jira;
  const token = config.jira_api_token ?? process.env.JIRA_API_TOKEN;
  const email = config.jira_email ?? process.env.JIRA_EMAIL;

  const missing: string[] = [];
  if (!jira) missing.push('jira.base_url');
  if (!token) missing.push('jira_api_token');
  if (jira?.deployment !== 'server' && !email) missing.push('jira_email');
  if (missing.length > 0 || !jira || !token) throw new JiraConfigError(missing);

  const isServer = jira.deployment === 'server';
  const authorization = isServer
    ? `Bearer ${token}`
    : `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}`;

  return {
    baseUrl: jira.base_url.replace(/\/+$/, ''),
    apiVersion: isServer ? 2 : 3,
    headers: { Authorization: authorization, Accept: 'application/json' },
  };
}

/**
 * Credentials in the shape `src/tools/jira.ts` takes. Cloud sends `email` (Basic auth, API v3);
 * Server/DC omits it so the sync layer sends a Bearer PAT (API v2). Throws `JiraConfigError`.
 */
export function resolveJiraCredentials(config: Config): JiraCredentials {
  const auth = resolveJiraAuth(config);
  const isServer = config.jira!.deployment === 'server';
  return {
    baseUrl: auth.baseUrl,
    email: isServer ? undefined : (config.jira_email ?? process.env.JIRA_EMAIL),
    token: (config.jira_api_token ?? process.env.JIRA_API_TOKEN)!,
    apiVersion: isServer ? '2' : '3',
  };
}

/**
 * Authenticated JSON request to the Jira REST API. `path` is relative to `/rest/api/<v>`,
 * e.g. `/myself` or `/issue/ABC-1`. Throws `JiraConfigError` / `JiraApiError`.
 */
export async function jiraRequest<T = unknown>(
  config: Config,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const auth = resolveJiraAuth(config);
  const url = `${auth.baseUrl}/rest/api/${auth.apiVersion}${path.startsWith('/') ? path : `/${path}`}`;
  const headers = { ...auth.headers };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(url, {
    method: init.method ?? 'GET',
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });

  if (!res.ok) throw new JiraApiError(res.status, await extractErrorMessage(res));
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

async function extractErrorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { errorMessages?: string[]; message?: string };
    const msg = body.errorMessages?.filter(Boolean).join('; ') || body.message;
    if (msg) return msg;
  } catch {
    // non-JSON body — fall through
  }
  return res.statusText || 'request failed';
}

export interface JiraCheck {
  name: string;
  ok: boolean;
  detail: string;
}

export interface JiraValidationResult {
  ok: boolean;
  checks: JiraCheck[];
}

/**
 * Validates the Jira setup: config/credentials present, credentials accepted (GET /myself),
 * and — when `jira.project_key` is set — that project is reachable. Never throws.
 */
export async function validateJiraSetup(config: Config): Promise<JiraValidationResult> {
  const checks: JiraCheck[] = [];

  try {
    resolveJiraAuth(config);
    checks.push({ name: 'Configuration', ok: true, detail: `${config.jira!.base_url} (${config.jira!.deployment})` });
  } catch (err) {
    const detail = err instanceof JiraConfigError ? err.message : String(err);
    return { ok: false, checks: [{ name: 'Configuration', ok: false, detail }] };
  }

  try {
    const me = await jiraRequest<{ displayName?: string; name?: string }>(config, '/myself');
    checks.push({ name: 'Credentials', ok: true, detail: `authenticated as ${me.displayName ?? me.name ?? 'unknown user'}` });
  } catch (err) {
    checks.push({ name: 'Credentials', ok: false, detail: describeFailure(err, 'verify jira_email / jira_api_token and base_url') });
    return { ok: false, checks };
  }

  const key = config.jira?.project_key;
  if (key) {
    try {
      const project = await jiraRequest<{ name?: string }>(config, `/project/${encodeURIComponent(key)}`);
      checks.push({ name: 'Project', ok: true, detail: `${key}${project.name ? ` — ${project.name}` : ''}` });
    } catch (err) {
      checks.push({ name: 'Project', ok: false, detail: describeFailure(err, `project "${key}" not found or not accessible`) });
    }
  }

  return { ok: checks.every((c) => c.ok), checks };
}

function describeFailure(err: unknown, hint: string): string {
  if (err instanceof JiraApiError) return `${err.message} — ${hint}`;
  const cause = err instanceof Error && err.cause instanceof Error ? ` (${err.cause.message})` : '';
  return `${err instanceof Error ? err.message : String(err)}${cause} — check base_url and network`;
}
