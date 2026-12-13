import type { Config } from '../../types.js';
import type { TicketSource } from './types.js';
import { createLarkTicketSource, type LarkTicketSourceHandle } from './lark-ticket-source.js';
import { createJiraTicketSource } from './jira-ticket-source.js';
import { createLinearTicketSource } from './linear-ticket-source.js';

/**
 * The ticket source selected by `config.ticket_source`. A discriminated union rather than a
 * bare `TicketSource` because `lv start` has one Lark-only step (syncing feature docs to the
 * Lark Features table, which needs the Lark source's cached token) that must not run for Jira or Linear.
 */
export type SelectedTicketSource =
  | { kind: 'lark'; source: LarkTicketSourceHandle }
  | { kind: 'jira'; source: TicketSource }
  | { kind: 'linear'; source: TicketSource };

export function createTicketSource(config: Config): SelectedTicketSource {
  switch (config.ticket_source) {
    case 'jira':
      return { kind: 'jira', source: createJiraTicketSource(config) };
    case 'linear':
      return { kind: 'linear', source: createLinearTicketSource(config) };
    case 'lark':
      return { kind: 'lark', source: createLarkTicketSource(config) };
  }
}
