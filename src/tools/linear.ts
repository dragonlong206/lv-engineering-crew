import fs from 'fs';
import path from 'path';
import { dedupeFilename, sanitizeFilename } from './jira.js';

/**
 * Linear GraphQL client: issue retrieval, workflow-state lookup, and state/sub-issue write-back.
 * Mirrors `src/tools/jira.ts` in shape (plain async functions, credentials as parameters) and
 * depends on nothing else in LV beyond Jira's file-name helpers.
 */

export interface LinearCredentials {
  /** GraphQL endpoint, e.g. `https://api.linear.app/graphql`. */
  apiUrl: string;
  /** Personal API key (sent as-is) or an OAuth access token (`lin_oauth_...`, sent as Bearer). */
  apiKey: string;
}

/** Thrown for any non-2xx response or GraphQL `errors`. Never contains credentials. */
export class LinearApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(`Linear API ${status}: ${message}`);
    this.name = 'LinearApiError';
  }
}

export function buildLinearAuthHeader(creds: LinearCredentials): string {
  return creds.apiKey.startsWith('lin_oauth_') ? `Bearer ${creds.apiKey}` : creds.apiKey;
}

/** Sends one GraphQL operation and returns its `data`. */
export async function linearRequest<T = Record<string, unknown>>(
  creds: LinearCredentials,
  query: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  const response = await fetch(creds.apiUrl, {
    method: 'POST',
    headers: { Authorization: buildLinearAuthHeader(creds), 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const text = await response.text();
  let body: { data?: T; errors?: { message?: string }[] } = {};
  try {
    body = JSON.parse(text);
  } catch {
    // non-JSON body — handled below
  }
  const gqlMessage = body.errors?.find((e) => e.message)?.message;
  if (!response.ok) {
    const hint = response.status === 401 || response.status === 403 ? ' — run `lv linear check` to verify linear_api_key' : '';
    throw new LinearApiError(response.status, `${gqlMessage ?? (text.slice(0, 200) || response.statusText)}${hint}`);
  }
  if (gqlMessage) throw new LinearApiError(response.status, gqlMessage);
  if (!body.data) throw new LinearApiError(response.status, 'empty response');
  return body.data;
}

// ---------------------------------------------------------------------------------------------
// Issues
// ---------------------------------------------------------------------------------------------

/** An ancestor issue; `parent` is only populated down to a fixed depth (see ISSUE_FIELDS). */
export interface LinearAncestor {
  identifier: string;
  labels?: { nodes: { name: string }[] };
  parent?: LinearAncestor | null;
}

export interface LinearIssue {
  id: string;
  identifier: string;
  title: string;
  description?: string | null;
  state?: { id: string; name: string; type: string } | null;
  team?: { id: string; key: string } | null;
  parent?: LinearAncestor | null;
  labels?: { nodes: { id: string; name: string }[] };
  attachments?: { nodes: { url: string; title?: string | null }[] };
}

const ANCESTOR_LEVEL = 'identifier labels { nodes { name } }';
// Up to five ancestor levels, enough for any realistic Linear hierarchy.
const ANCESTOR_FIELDS = [1, 2, 3, 4].reduce((inner) => `${ANCESTOR_LEVEL} parent { ${inner} }`, ANCESTOR_LEVEL);

const ISSUE_FIELDS = `id identifier title description
  state { id name type }
  team { id key }
  parent { ${ANCESTOR_FIELDS} }
  labels { nodes { id name } }
  attachments { nodes { url title } }`;

/** Fetches an issue by identifier (`ENG-123`). Throws an error naming the identifier when it does not exist. */
export async function fetchLinearIssue(identifier: string, creds: LinearCredentials): Promise<LinearIssue> {
  let data: { issue?: LinearIssue | null };
  try {
    data = await linearRequest<{ issue?: LinearIssue | null }>(
      creds,
      `query($id: String!) { issue(id: $id) { ${ISSUE_FIELDS} } }`,
      { id: identifier },
    );
  } catch (err) {
    if (err instanceof LinearApiError) throw new LinearApiError(err.status, `${err.message.replace(/^Linear API \d+: /, '')} (issue ${identifier})`);
    throw err;
  }
  if (!data.issue) throw new LinearApiError(404, `issue ${identifier} not found`);
  return data.issue;
}

export interface LinearState {
  id: string;
  name: string;
  type: string;
  position: number;
}

/** Workflow states of a team, in board order. */
export async function fetchTeamStates(teamId: string, creds: LinearCredentials): Promise<LinearState[]> {
  const data = await linearRequest<{ team?: { states: { nodes: LinearState[] } } | null }>(
    creds,
    `query($id: String!) { team(id: $id) { states { nodes { id name type position } } } }`,
    { id: teamId },
  );
  return [...(data.team?.states.nodes ?? [])].sort((a, b) => a.position - b.position);
}

/** Moves an issue (by its uuid) to a workflow state. */
export async function updateLinearIssueState(issueId: string, stateId: string, creds: LinearCredentials): Promise<void> {
  const data = await linearRequest<{ issueUpdate?: { success?: boolean } }>(
    creds,
    `mutation($id: String!, $input: IssueUpdateInput!) { issueUpdate(id: $id, input: $input) { success } }`,
    { id: issueId, input: { stateId } },
  );
  if (!data.issueUpdate?.success) throw new LinearApiError(200, 'issueUpdate did not succeed');
}

/** Creates a sub-issue under `parentId` (a uuid) in `teamId` and returns its identifier. */
export async function createLinearSubIssue(
  input: { teamId: string; parentId: string; title: string; description?: string; labelIds?: string[] },
  creds: LinearCredentials,
): Promise<{ identifier: string }> {
  const payload: Record<string, unknown> = { teamId: input.teamId, parentId: input.parentId, title: input.title };
  if (input.description?.trim()) payload.description = input.description;
  if (input.labelIds?.length) payload.labelIds = input.labelIds;
  const data = await linearRequest<{ issueCreate?: { success?: boolean; issue?: { identifier?: string } | null } }>(
    creds,
    `mutation($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { identifier } } }`,
    { input: payload },
  );
  const identifier = data.issueCreate?.issue?.identifier;
  if (!data.issueCreate?.success || !identifier) throw new LinearApiError(200, `issueCreate did not return an identifier for the sub-issue of ${input.parentId}`);
  return { identifier };
}

// ---------------------------------------------------------------------------------------------
// Attachments
// ---------------------------------------------------------------------------------------------

/**
 * Downloads files into `destDir` with the API key. Filenames are sanitized and de-duplicated;
 * one file's failure is collected into `failed` rather than thrown.
 */
export async function downloadLinearAttachments(
  files: { name: string; url: string }[],
  destDir: string,
  creds: LinearCredentials,
): Promise<{ downloaded: string[]; failed: { name: string; error: string }[] }> {
  const downloaded: string[] = [];
  const failed: { name: string; error: string }[] = [];
  if (files.length === 0) return { downloaded, failed };

  fs.mkdirSync(destDir, { recursive: true });
  const used = new Set<string>();
  for (const file of files) {
    try {
      const response = await fetch(file.url, { headers: { Authorization: buildLinearAuthHeader(creds) } });
      if (!response.ok) throw new Error(`Linear download error ${response.status} for ${file.name}`);
      // Upload URLs carry no file name; when ours has no extension, borrow the served one.
      let name = file.name;
      if (!path.extname(name)) {
        const served = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(response.headers.get('content-disposition') ?? '')?.[1];
        let decoded = served ?? '';
        try { decoded = decodeURIComponent(decoded); } catch { /* literal % in a plain filename= */ }
        const ext = path.extname(decoded);
        if (ext) name += ext;
      }
      const filename = dedupeFilename(sanitizeFilename(name), used);
      used.add(filename);
      fs.writeFileSync(path.join(destDir, filename), Buffer.from(await response.arrayBuffer()));
      downloaded.push(filename);
    } catch (err) {
      failed.push({ name: file.name, error: (err as Error).message });
    }
  }
  return { downloaded, failed };
}
