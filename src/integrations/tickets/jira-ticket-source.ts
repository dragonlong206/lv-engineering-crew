import type { Config } from '../../types.js';
import type { Ticket, TicketSource } from './types.js';
import { resolveJiraCredentials } from '../jira/client.js';
import {
  fetchJiraTicket,
  downloadJiraAttachments,
  transitionJiraIssue,
  createJiraSubtask,
  JiraTransitionNotFoundError,
  type JiraTicket,
  type JiraFieldMapping,
} from '../../tools/jira.js';
import {
  mapJiraIssueToTicket,
  mapWorkflowStateToJiraStatuses,
  mapJiraStatus,
  type JiraIssue,
  type JiraMappingConfig,
} from './jira-mapping.js';
import { printWarn, printSuccess } from '../../cli/helpers.js';

/** What this source stashes on `Ticket.raw` — read back only by this same source's own methods. */
interface JiraRaw {
  issue: unknown;
}

/**
 * `TicketSource` backed by Jira. Config/credentials come from `resolveJiraCredentials()`, issues
 * are fetched by `tools/jira.ts` and converted to the source-agnostic `Ticket` by
 * `mapJiraIssueToTicket()`. Jira has no Feature ID column, so feature IDs are read from labels
 * (default `F\d+`) and `updateFeatureId` is a no-op; sub-tasks are created under the parent in its project.
 * Not selected by `lv start` yet — that needs a config-driven ticket-source selector.
 */
export function createJiraTicketSource(config: Config): TicketSource {
  const creds = () => resolveJiraCredentials(config);
  const jira = config.jira;
  // Same custom-field ids drive both the fetch (which fields to request) and the mapping.
  const fieldMapping: JiraFieldMapping = {
    featureIdField: jira?.feature_id_field,
    uiDesignField: jira?.ui_design_field,
  };
  const mappingConfig: JiraMappingConfig = { ...fieldMapping, statusMap: jira?.status_map };

  return {
    async fetch(ticketId: string): Promise<Ticket> {
      const jiraTicket: JiraTicket = await fetchJiraTicket(ticketId, creds(), fieldMapping);
      const ticket = mapJiraIssueToTicket({ key: jiraTicket.id, fields: jiraTicket.rawFields }, mappingConfig);
      // `rawFields` is the full field set; keep it so write-backs can see the original issue.
      return { ...ticket, raw: { issue: { key: jiraTicket.id, fields: jiraTicket.rawFields } } satisfies JiraRaw };
    },

    async downloadAttachments(ticket, destDir) {
      return downloadJiraAttachments(
        ticket.attachments.map((a) => ({ id: a.fileToken, name: a.name, contentUrl: a.fileToken })),
        destDir,
        creds(),
      );
    },

    async updateFeatureId() {
      // Jira has no Feature ID column to write back to; feature IDs live in labels.
    },

    async updateStatus(ticket) {
      const issue = (ticket.raw as JiraRaw | undefined)?.issue as JiraIssue | undefined;
      if (issue && mapJiraStatus(issue.fields?.status, mappingConfig) === 'in_dev') return; // already there
      for (const name of mapWorkflowStateToJiraStatuses('in_dev', mappingConfig)) {
        try {
          await transitionJiraIssue(ticket.id, name, creds());
          printSuccess(`Updated Jira issue ${ticket.id} status to "${name}".`);
          return;
        } catch (err) {
          if (err instanceof JiraTransitionNotFoundError) continue; // try the next candidate status name
          // Auth/network/server failure: further candidates would fail the same way.
          printWarn(`Could not update Jira issue ${ticket.id}: ${err instanceof Error ? err.message : String(err)}`);
          return;
        }
      }
      printWarn(`Could not move Jira issue ${ticket.id} to an in-development status; leaving it unchanged.`);
    },

    async createSubtickets(parent, subtasks) {
      const created: { id: string; title: string }[] = [];
      const failed: { title: string; error: string }[] = [];
      // With no feature_id_field, features live in labels, so the sub-task inherits them there.
      const labels = jira?.feature_id_field ? undefined : parent.featureIds;
      for (const s of subtasks) {
        try {
          const { key } = await createJiraSubtask(parent.id, { title: s.title, description: s.description, labels }, creds());
          created.push({ id: key, title: s.title });
        } catch (err) {
          failed.push({ title: s.title, error: err instanceof Error ? err.message : String(err) });
        }
      }
      return { created, failed };
    },
  };
}
