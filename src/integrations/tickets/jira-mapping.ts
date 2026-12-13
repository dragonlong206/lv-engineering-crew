import type { Ticket } from './types.js';

/**
 * Pure mapping from Jira issues/statuses to LV's source-agnostic `Ticket` model and workflow
 * states. No I/O, no config loading, no dependency on other Jira modules: auth/config and
 * lookup/sync layers call into this with a Jira issue payload and a `JiraMappingConfig`.
 */

// ---------- LV workflow states ----------

export const LV_WORKFLOW_STATES = ['todo', 'in_dev', 'in_review', 'done', 'cancelled'] as const;
export type LvWorkflowState = (typeof LV_WORKFLOW_STATES)[number];

// ---------- Jira issue shape (the subset of REST v2/v3 `issue` we read) ----------

export interface JiraStatus {
  name: string;
  statusCategory?: { key?: string; name?: string };
}

export interface JiraAttachment {
  id: string;
  filename: string;
  /** Download URL. */
  content?: string;
}

export interface JiraIssue {
  key: string;
  id?: string;
  fields: {
    summary?: string | null;
    /** Plain string (REST v2) or Atlassian Document Format object (REST v3). */
    description?: unknown;
    status?: JiraStatus;
    labels?: string[];
    attachment?: JiraAttachment[];
    parent?: { key: string } | null;
    project?: { key: string } | null;
    /** Custom fields, addressed by id (e.g. `customfield_10050`). */
    [field: string]: unknown;
  };
}

// ---------- Config ----------

export interface JiraMappingConfig {
  /** Custom field id holding feature IDs (comma/space separated string, array, or ADF). Unset: use labels. */
  featureIdField?: string;
  /** Regex source matching labels that are feature IDs. Default `^F\d+$`. Used when `featureIdField` is unset. */
  featureIdLabelPattern?: string;
  /** Custom field id holding UI design references (string, URL list, or ADF). Unset skips capture. */
  uiDesignField?: string;
  /** Jira status name (case-insensitive) -> LV workflow state; checked before any default. */
  statusMap?: Record<string, LvWorkflowState>;
}

export const DEFAULT_FEATURE_ID_LABEL_PATTERN = '^F\\d+$';

/** Default Jira status names (lowercase) that refine or override the status-category mapping. */
export const DEFAULT_STATUS_NAME_MAP: Record<string, LvWorkflowState> = {
  'to do': 'todo',
  backlog: 'todo',
  open: 'todo',
  'in progress': 'in_dev',
  'in development': 'in_dev',
  'in review': 'in_review',
  'code review': 'in_review',
  review: 'in_review',
  done: 'done',
  closed: 'done',
  resolved: 'done',
  cancelled: 'cancelled',
  canceled: 'cancelled',
  "won't do": 'cancelled',
  "won't fix": 'cancelled',
};

const CATEGORY_TO_STATE: Record<string, LvWorkflowState> = {
  new: 'todo',
  indeterminate: 'in_dev',
  done: 'done',
};

// ---------- Status mapping ----------

/** Precedence: config override > default name table > status category > `todo`. */
export function mapJiraStatus(status: JiraStatus | undefined, config: JiraMappingConfig = {}): LvWorkflowState {
  if (!status) return 'todo';
  const name = status.name?.trim().toLowerCase() ?? '';
  const overrides = lowerKeys(config.statusMap);
  if (name in overrides) return overrides[name];
  if (name in DEFAULT_STATUS_NAME_MAP) return DEFAULT_STATUS_NAME_MAP[name];
  const category = status.statusCategory?.key?.toLowerCase();
  if (category && category in CATEGORY_TO_STATE) return CATEGORY_TO_STATE[category];
  return 'todo';
}

/**
 * Candidate Jira status names for an LV state (for choosing a transition target): config
 * entries first (original casing, config order), then defaults (title-cased), deduped.
 */
export function mapWorkflowStateToJiraStatuses(
  state: LvWorkflowState,
  config: JiraMappingConfig = {},
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (n: string) => {
    if (!seen.has(n.toLowerCase())) {
      seen.add(n.toLowerCase());
      out.push(n);
    }
  };
  for (const [n, s] of Object.entries(config.statusMap ?? {})) if (s === state) add(n);
  for (const [n, s] of Object.entries(DEFAULT_STATUS_NAME_MAP)) if (s === state) add(titleCase(n));
  return out;
}

// ---------- Issue -> Ticket ----------

export function mapJiraIssueToTicket(issue: JiraIssue, config: JiraMappingConfig = {}): Ticket {
  const f = issue.fields ?? {};
  const projectKey = f.project?.key ?? issue.key.split('-')[0];
  return {
    id: issue.key,
    title: f.summary ?? '',
    description: jiraTextToPlain(f.description),
    featureIds: extractFeatureIds(issue, config),
    uiDesignRefs: config.uiDesignField ? extractRefs(f[config.uiDesignField]) : [],
    attachments: (f.attachment ?? []).map((a) => ({
      fileToken: a.content || a.id,
      name: a.filename,
    })),
    parentId: f.parent?.key || undefined,
    projectRefs: projectKey ? [projectKey] : [],
    raw: issue,
  };
}

/**
 * Flattens a custom-field value into strings: plain strings/numbers, arrays, ADF docs, and
 * option/user/link-style objects (`{ value | name | displayName | url | text }`, as returned by
 * select, multi-select, user and URL fields).
 */
function fieldValueStrings(value: unknown): string[] {
  if (value == null) return [];
  if (typeof value === 'string') return [value];
  if (typeof value === 'number') return [String(value)];
  if (Array.isArray(value)) return value.flatMap(fieldValueStrings);
  if (typeof value === 'object') {
    const o = value as Record<string, unknown>;
    if (o.type === 'doc') return [jiraTextToPlain(o)];
    for (const key of ['value', 'name', 'displayName', 'url', 'text']) {
      if (typeof o[key] === 'string') return [o[key] as string];
    }
  }
  return [];
}

function extractFeatureIds(issue: JiraIssue, config: JiraMappingConfig): string[] {
  const f = issue.fields;
  const values = config.featureIdField
    ? fieldValueStrings(f[config.featureIdField]).flatMap((s) => splitTokens(s))
    : (() => {
        const re = new RegExp(config.featureIdLabelPattern ?? DEFAULT_FEATURE_ID_LABEL_PATTERN);
        return (f.labels ?? []).filter((l) => re.test(l));
      })();
  return [...new Set(values)];
}

/** Each string value contributes its URLs if it has any (so "Figma file: https://…" yields just the URL), else its tokens. */
function extractRefs(value: unknown): string[] {
  const refs = fieldValueStrings(value).flatMap((s) => (s.match(/https?:\/\/[^\s,;<>"')\]]+/g) ?? splitTokens(s, /[\s,]+/)).map((r) => r.replace(/[.,;:!?]+$/, '')));
  return [...new Set(refs)];
}

function splitTokens(text: string, sep: RegExp = /[\s,;]+/): string[] {
  return text.split(sep).map((s) => s.trim()).filter(Boolean);
}

// ---------- Text conversion (plain / ADF) ----------

/** Converts a Jira text value (string, array of strings/ADF, or ADF doc) to plain text. */
export function jiraTextToPlain(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  if (Array.isArray(value)) return value.map(jiraTextToPlain).filter(Boolean).join(' ');
  if (typeof value === 'object') return adfToPlain(value as AdfNode).trim();
  return '';
}

interface AdfNode {
  type?: string;
  text?: string;
  content?: AdfNode[];
  attrs?: Record<string, unknown>;
}

function adfToPlain(node: AdfNode, listPrefix = ''): string {
  const kids = node.content ?? [];
  const inline = () => kids.map((k) => adfToPlain(k)).join('');
  switch (node.type) {
    case 'text':
      return node.text ?? '';
    case 'hardBreak':
      return '\n';
    case 'mention':
      return String(node.attrs?.text ?? '');
    case 'inlineCard':
      return String(node.attrs?.url ?? '');
    case 'emoji':
      return String(node.attrs?.text ?? node.attrs?.shortName ?? '');
    case 'rule':
      return '---\n\n';
    case 'codeBlock':
      return '```' + String(node.attrs?.language ?? '') + '\n' + inline().replace(/\n+$/, '') + '\n```\n\n';
    case 'table':
      return kids.map((k) => adfToPlain(k).trim()).join('\n') + '\n\n';
    case 'tableRow':
      return kids.map((k) => adfToPlain(k).trim().replace(/\s*\n+\s*/g, ' ')).join(' | ');
    case 'paragraph':
    case 'heading':
      return inline() + '\n\n';
    case 'bulletList':
    case 'orderedList': {
      const ordered = node.type === 'orderedList';
      const lines = kids.map((k, i) => {
        const body = adfToPlain(k).trim().replace(/\n{2,}/g, '\n');
        return `${ordered ? `${i + 1}. ` : '- '}${body}`;
      });
      return lines.join('\n') + '\n\n';
    }
    case 'listItem':
    case 'doc':
    default:
      return kids.map((k) => adfToPlain(k, listPrefix)).join('');
  }
}

// ---------- helpers ----------

function lowerKeys(map: Record<string, LvWorkflowState> | undefined): Record<string, LvWorkflowState> {
  return Object.fromEntries(Object.entries(map ?? {}).map(([k, v]) => [k.trim().toLowerCase(), v]));
}

function titleCase(s: string): string {
  return s.replace(/(^|\s)[a-z]/g, (c) => c.toUpperCase());
}
