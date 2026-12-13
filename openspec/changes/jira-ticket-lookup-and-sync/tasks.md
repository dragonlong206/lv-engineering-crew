## 1. Client core

- [x] 1.1 Create `src/tools/jira.ts` with `JiraCredentials`, `JiraTicket` types, auth header builder and a shared request helper; verify `npx tsc --noEmit` passes. Covers: Authentication modes (Basic credentials, Bearer credentials).
- [x] 1.2 Implement ADF-to-text flattening; verify with scripted check of "Issue with ADF description".

## 2. Retrieval and sync

- [x] 2.1 Implement `fetchJiraTicket` with field mapping and parent handling; verify scripted scenarios: Issue exists, Issue not found, Empty summary, Feature ID field configured, Native parent.
- [x] 2.2 Implement `searchJiraTickets` (JQL pagination) and `syncJiraTickets` (batch with failures); verify scenarios: Multiple pages, One key fails.

## 3. Write-back and attachments

- [x] 3.1 Implement `transitionJiraIssue` and `addJiraComment`; verify scenarios: Status reachable, Status not reachable, Add comment.
- [x] 3.2 Implement `downloadJiraAttachments`; verify scenario: Duplicate names.

## 4. Verification

- [x] 4.1 Write a scripted mock-server check (no test framework in repo; script kept outside the repo) exercising every delta scenario, and run it with tsx.
- [x] 4.2 Run `npx tsc --noEmit` and `npm run build`; both must succeed.
