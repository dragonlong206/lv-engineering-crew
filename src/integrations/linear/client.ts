import type { Config } from '../../types.js';
import { linearRequest, LinearApiError, type LinearCredentials } from '../../tools/linear.js';

/** Thrown when Linear settings/credentials are missing. `missing` names every absent setting. */
export class LinearConfigError extends Error {
  constructor(public readonly missing: string[]) {
    super(`Linear is not fully configured — missing: ${missing.join(', ')}`);
    this.name = 'LinearConfigError';
  }
}

/** True when a `linear:` block exists in config (the API key is checked by `resolveLinearCredentials`). */
export function isLinearConfigured(config: Config): boolean {
  return config.linear !== undefined;
}

/**
 * Resolves the GraphQL endpoint and API key from config (+ `LINEAR_API_KEY` env fallback).
 * Throws `LinearConfigError` listing every missing setting; never includes the key.
 */
export function resolveLinearCredentials(config: Config): LinearCredentials {
  const apiKey = config.linear_api_key ?? process.env.LINEAR_API_KEY;
  const missing: string[] = [];
  if (!config.linear) missing.push('linear');
  if (!apiKey) missing.push('linear_api_key (or LINEAR_API_KEY)');
  if (missing.length > 0 || !config.linear || !apiKey) throw new LinearConfigError(missing);
  return { apiUrl: config.linear.api_url, apiKey };
}

export interface LinearCheck {
  name: string;
  ok: boolean;
  detail: string;
}

export interface LinearValidationResult {
  ok: boolean;
  checks: LinearCheck[];
}

/**
 * Validates the Linear setup: config/credentials present, key accepted (viewer query), and —
 * when `linear.team_key` is set — that the team is visible. Never throws.
 */
export async function validateLinearSetup(config: Config): Promise<LinearValidationResult> {
  const checks: LinearCheck[] = [];

  let creds: LinearCredentials;
  try {
    creds = resolveLinearCredentials(config);
    checks.push({ name: 'Configuration', ok: true, detail: creds.apiUrl });
  } catch (err) {
    const detail = err instanceof LinearConfigError ? err.message : String(err);
    return { ok: false, checks: [{ name: 'Configuration', ok: false, detail }] };
  }

  try {
    const data = await linearRequest<{ viewer?: { name?: string; email?: string } }>(creds, '{ viewer { name email } }');
    checks.push({ name: 'Credentials', ok: true, detail: `authenticated as ${data.viewer?.name ?? data.viewer?.email ?? 'unknown user'}` });
  } catch (err) {
    checks.push({ name: 'Credentials', ok: false, detail: describeFailure(err, 'verify linear_api_key') });
    return { ok: false, checks };
  }

  const key = config.linear?.team_key;
  if (key) {
    try {
      const data = await linearRequest<{ teams?: { nodes: { key: string; name?: string }[] } }>(
        creds,
        'query($key: String!) { teams(filter: { key: { eq: $key } }) { nodes { key name } } }',
        { key },
      );
      const team = data.teams?.nodes?.[0];
      if (!team) throw new LinearApiError(404, `team "${key}" not found or not accessible`);
      checks.push({ name: 'Team', ok: true, detail: `${key}${team.name ? ` — ${team.name}` : ''}` });
    } catch (err) {
      checks.push({ name: 'Team', ok: false, detail: describeFailure(err, `team "${key}" not found or not accessible`) });
    }
  }

  return { ok: checks.every((c) => c.ok), checks };
}

function describeFailure(err: unknown, hint: string): string {
  if (err instanceof LinearApiError) return err.message.includes('lv linear check') || err.message.includes(hint) ? err.message : `${err.message} — ${hint}`;
  const cause = err instanceof Error && err.cause instanceof Error ? ` (${err.cause.message})` : '';
  return `${err instanceof Error ? err.message : String(err)}${cause} — check linear.api_url and network`;
}
