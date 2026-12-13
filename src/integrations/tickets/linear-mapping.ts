import type { Ticket } from './types.js';
import type { LinearAncestor, LinearIssue } from '../../tools/linear.js';
import type { LvWorkflowState } from './jira-mapping.js';

/**
 * Pure mapping from Linear issues/workflow states to LV's source-agnostic `Ticket` model and
 * workflow states. No I/O; mirrors `jira-mapping.ts`.
 */

export interface LinearMappingConfig {
  /** Linear workflow state name (case-insensitive) -> LV workflow state; checked before the type defaults. */
  statusMap?: Record<string, LvWorkflowState>;
  /** Regex source matching labels that are feature IDs. Default `^F\d+$`. */
  featureIdLabelPattern?: string;
  /** Label name (case-insensitive) marking a feature issue; its identifier becomes a feature ID. */
  featureParentLabel?: string;
}

export const DEFAULT_FEATURE_ID_LABEL_PATTERN = '^F\\d+$';

const TYPE_TO_STATE: Record<string, LvWorkflowState> = {
  triage: 'todo',
  backlog: 'todo',
  unstarted: 'todo',
  started: 'in_dev',
  completed: 'done',
  canceled: 'cancelled',
};

/** Precedence: config name override > "in review" name refinement > state type > `todo`. */
export function mapLinearState(
  state: { name: string; type: string } | null | undefined,
  config: LinearMappingConfig = {},
): LvWorkflowState {
  if (!state) return 'todo';
  const name = state.name.trim().toLowerCase();
  for (const [n, s] of Object.entries(config.statusMap ?? {})) {
    if (n.trim().toLowerCase() === name) return s;
  }
  if (state.type === 'started' && /\breview\b/.test(name)) return 'in_review';
  return TYPE_TO_STATE[state.type] ?? 'todo';
}

/**
 * Files uploaded into a markdown description live on `uploads.linear.app`. Their URLs carry no
 * file name (the last segment is an id), so the name comes from the markdown link or image text
 * (`[spec.pdf](url)`), falling back to that segment.
 */
export function extractUploadedFiles(description: string | null | undefined): { name: string; url: string }[] {
  if (!description) return [];
  const labels = new Map<string, string>();
  for (const m of description.matchAll(/!?\[([^\]]*)\]\((https:\/\/uploads\.linear\.app\/[^\s)]+)\)/g)) {
    const url = m[2].replace(/[.,;:!?]+$/, '');
    if (m[1].trim() && !labels.has(url)) labels.set(url, m[1].trim());
  }
  const seen = new Set<string>();
  const out: { name: string; url: string }[] = [];
  for (const m of description.matchAll(/https:\/\/uploads\.linear\.app\/[^\s)<>"']+/g)) {
    const url = m[0].replace(/[.,;:!?]+$/, '');
    if (seen.has(url)) continue;
    seen.add(url);
    const last = url.split('?')[0].split('/').pop() ?? '';
    let name = last;
    try {
      name = decodeURIComponent(last);
    } catch {
      // keep the raw segment
    }
    out.push({ name: labels.get(url) ?? (name || 'attachment'), url });
  }
  return out;
}

function isFigmaUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === 'figma.com' || host.endsWith('.figma.com');
  } catch {
    return false;
  }
}

/** Identifier of the nearest issue (the issue itself first, then its ancestors) carrying `label`. */
export function findFeatureIssue(
  issue: { identifier: string; labels?: { nodes: { name: string }[] }; parent?: LinearAncestor | null },
  label: string | undefined,
): string | undefined {
  const want = label?.trim().toLowerCase();
  if (!want) return undefined;
  for (let node: typeof issue | null | undefined = issue; node; node = node.parent) {
    if ((node.labels?.nodes ?? []).some((l) => l.name.trim().toLowerCase() === want)) return node.identifier;
  }
  return undefined;
}

export function mapLinearIssueToTicket(issue: LinearIssue, config: LinearMappingConfig = {}): Ticket {
  const re = new RegExp(config.featureIdLabelPattern ?? DEFAULT_FEATURE_ID_LABEL_PATTERN);
  const featureIds = [...new Set((issue.labels?.nodes ?? []).map((l) => l.name).filter((n) => re.test(n)))];
  const featureIssue = findFeatureIssue(issue, config.featureParentLabel);
  if (featureIssue && !featureIds.includes(featureIssue)) featureIds.push(featureIssue);
  const uiDesignRefs = [...new Set((issue.attachments?.nodes ?? []).map((a) => a.url).filter(isFigmaUrl))];
  return {
    id: issue.identifier,
    title: issue.title,
    description: issue.description ?? '',
    featureIds,
    uiDesignRefs,
    attachments: extractUploadedFiles(issue.description).map((f) => ({ fileToken: f.url, name: f.name })),
    parentId: issue.parent?.identifier || undefined,
    projectRefs: issue.team?.key ? [issue.team.key] : [],
    raw: issue,
  };
}
