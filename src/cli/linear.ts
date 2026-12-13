import { loadConfig } from '../config.js';
import { isLinearConfigured, validateLinearSetup } from '../integrations/linear/client.js';
import { printError, printInfo, printSuccess } from './helpers.js';

/** `lv linear check` — validates Linear config, API key and optional team access. */
export async function runLinearCheck(): Promise<void> {
  const config = loadConfig();

  if (!isLinearConfigured(config)) {
    throw new Error(
      'Linear is not configured. Add a `linear:` block (e.g. team_key) to .lv.yaml and linear_api_key to .lv.local.yaml — see docs/guides/configuration.md.',
    );
  }

  printInfo('Checking Linear setup...');
  const result = await validateLinearSetup(config);
  for (const check of result.checks) {
    (check.ok ? printSuccess : printError)(`${check.name}: ${check.detail}`);
  }

  if (!result.ok) throw new Error('Linear setup check failed.');
}
