import type { Config } from '../../types.js';
import type { Ticket, TicketSource } from './types.js';
import { resolveLinearCredentials } from '../linear/client.js';
import {
  fetchLinearIssue,
  fetchTeamStates,
  updateLinearIssueState,
  createLinearSubIssue,
  downloadLinearAttachments,
  type LinearIssue,
} from '../../tools/linear.js';
import { mapLinearIssueToTicket, mapLinearState, type LinearMappingConfig } from './linear-mapping.js';
import { printWarn, printSuccess } from '../../cli/helpers.js';

/**
 * `TicketSource` backed by Linear. Issues are fetched by identifier (`ENG-123`) through the
 * GraphQL API and converted by `mapLinearIssueToTicket()`. Feature IDs come from labels, so
 * `updateFeatureId` is a no-op; sub-issues are created under the parent in its team.
 */
export function createLinearTicketSource(config: Config): TicketSource {
  const creds = () => resolveLinearCredentials(config);
  const linear = config.linear;
  const mappingConfig: LinearMappingConfig = {
    statusMap: linear?.status_map,
    featureIdLabelPattern: linear?.feature_id_label_pattern,
    featureParentLabel: linear?.feature_parent_label,
  };
  const issueOf = (ticket: Ticket) => ticket.raw as LinearIssue;

  return {
    async fetch(ticketId: string): Promise<Ticket> {
      return mapLinearIssueToTicket(await fetchLinearIssue(ticketId, creds()), mappingConfig);
    },

    async downloadAttachments(ticket, destDir) {
      return downloadLinearAttachments(
        ticket.attachments.map((a) => ({ name: a.name, url: a.fileToken })),
        destDir,
        creds(),
      );
    },

    async updateFeatureId() {
      // Feature IDs live in Linear labels; there is nothing to write back.
    },

    async updateStatus(ticket) {
      const issue = issueOf(ticket);
      if (issue.state?.type === 'started') return; // already in progress
      try {
        if (!issue.team?.id) throw new Error('issue has no team');
        const states = await fetchTeamStates(issue.team.id, creds());
        const mapped = Object.entries(linear?.status_map ?? {})
          .filter(([, v]) => v === 'in_dev')
          .map(([n]) => n.trim().toLowerCase());
        const wanted = states.find((s) => mapped.includes(s.name.trim().toLowerCase())) ?? states.find((s) => s.type === 'started');
        if (!wanted) throw new Error('team has no started-type workflow state');
        await updateLinearIssueState(issue.id, wanted.id, creds());
        printSuccess(`Updated Linear issue ${ticket.id} status to "${wanted.name}".`);
      } catch (err) {
        printWarn(`Could not move Linear issue ${ticket.id} to an in-development status: ${err instanceof Error ? err.message : String(err)}`);
      }
    },

    async createSubtickets(parent, subtasks) {
      const created: { id: string; title: string }[] = [];
      const failed: { title: string; error: string }[] = [];
      const issue = issueOf(parent);
      // The feature marker must not be copied, or every sub-issue would become its own feature.
      const featureLabel = linear?.feature_parent_label?.trim().toLowerCase();
      const labelIds = issue.labels?.nodes.filter((l) => l.name.trim().toLowerCase() !== featureLabel).map((l) => l.id);
      for (const s of subtasks) {
        try {
          if (!issue.team?.id) throw new Error('parent issue has no team');
          const { identifier } = await createLinearSubIssue(
            {
              teamId: issue.team.id,
              parentId: issue.id,
              title: s.title,
              description: s.description,
              labelIds,
            },
            creds(),
          );
          created.push({ id: identifier, title: s.title });
        } catch (err) {
          failed.push({ title: s.title, error: err instanceof Error ? err.message : String(err) });
        }
      }
      return { created, failed };
    },
  };
}
