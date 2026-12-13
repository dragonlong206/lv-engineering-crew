## 1. Types and workflow states

- [x] 1.1 Create `src/integrations/tickets/jira-mapping.ts` with Jira issue types, `JiraMappingConfig`, `LvWorkflowState` and `LV_WORKFLOW_STATES`; verify with `npx tsc --noEmit`

## 2. Field mapping

- [x] 2.1 Implement ADF/plain-text description conversion and `mapJiraIssueToTicket()` (id, title, description, parentId, projectRefs, attachments, raw); verify via scripted check of the "Basic issue", "ADF description" and "Missing optional fields" scenarios
- [x] 2.2 Implement feature-ID (labels / custom field), UI design ref and attachment mapping; verify via scripted check of "Feature IDs from labels", "Feature IDs from custom field", "UI design refs from custom field", "Attachments mapped"

## 3. Status mapping

- [x] 3.1 Implement `mapJiraStatus()` and `mapWorkflowStateToJiraStatuses()`; verify via scripted check of "Category-based mapping", "Name override wins", "Default name refinement", "Unknown status", "Reverse lookup", "Config-overridden reverse lookup"

## 4. Verification

- [x] 4.1 Write a scratch script (no test framework exists, none introduced) under the scratchpad exercising every scenario above with `tsx`; all pass
- [x] 4.2 Run `npx tsc --noEmit` and `npm run build`; both succeed
