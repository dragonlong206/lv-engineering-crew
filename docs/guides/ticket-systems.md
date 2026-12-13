# Ticket systems

LV supports Lark Base (the default), Jira and Linear out of the box, and isn't tied to any of them. Pick one with `ticket_source: lark | jira | linear` in `.lv.yaml`; see [Configuration](configuration.md) for the Jira and Linear setup, `lv jira check` and `lv linear check`. Splitting a big Jira or Linear ticket creates sub-tasks or sub-issues under it. `lv start` reaches tickets only through a small `TicketSource` interface ([`src/integrations/tickets/types.ts`](../../src/integrations/tickets/types.ts)):

- fetch a ticket (title, description, feature IDs, UI design references)
- download its attachments
- write feature IDs and status back to the ticket
- create sub-tickets when a big task is split

Supporting GitHub Issues or an in-house tracker means implementing that interface and adding it to the `ticket_source` selector (`createTicketSource()`). The rest of the workflow (branching, `state.yaml`, OpenSpec, doc sync) stays the same.

Want LV with your ticket system? [Open an issue or a pull request](https://github.com/dragonlong206/lv-engineering-crew/issues). In the meantime, `lv start --description "..."` works with any tracker: paste the ticket's text and go.
