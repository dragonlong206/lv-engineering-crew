# Ticket systems

LV supports Lark Base (the default) and Jira out of the box, and isn't tied to either. Pick one with `ticket_source: lark | jira` in `.lv.yaml`; see [Configuration](configuration.md) for the Jira setup and `lv jira check`. Jira can't create sub-tickets yet, so ticket splitting reports a failure per sub-task there. `lv start` reaches tickets only through a small `TicketSource` interface ([`src/integrations/tickets/types.ts`](../../src/integrations/tickets/types.ts)):

- fetch a ticket (title, description, feature IDs, UI design references)
- download its attachments
- write feature IDs and status back to the ticket
- create sub-tickets when a big task is split

Supporting Linear, GitHub Issues, or an in-house tracker means implementing that interface and adding it to the `ticket_source` selector (`createTicketSource()`). The rest of the workflow (branching, `state.yaml`, OpenSpec, doc sync) stays the same.

Want LV with your ticket system? [Open an issue or a pull request](https://github.com/dragonlong206/lv-engineering-crew/issues). In the meantime, `lv start --description "..."` works with any tracker: paste the ticket's text and go.
