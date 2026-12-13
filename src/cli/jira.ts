import { loadConfig } from '../config.js';
import { isJiraConfigured, validateJiraSetup } from '../integrations/jira/client.js';
import { printError, printInfo, printSuccess } from './helpers.js';

/** `lv jira check` — validates Jira config, credentials and optional project access. */
export async function runJiraCheck(): Promise<void> {
  const config = loadConfig();

  if (!isJiraConfigured(config)) {
    throw new Error(
      'Jira is not configured. Add a `jira:` block (base_url, deployment, project_key) to .lv.yaml and jira_email / jira_api_token to .lv.local.yaml — see docs/guides/configuration.md.',
    );
  }

  printInfo('Checking Jira setup...');
  const result = await validateJiraSetup(config);
  for (const check of result.checks) {
    (check.ok ? printSuccess : printError)(`${check.name}: ${check.detail}`);
  }

  if (!result.ok) throw new Error('Jira setup check failed.');
}
