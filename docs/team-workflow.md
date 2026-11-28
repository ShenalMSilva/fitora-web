# Team Workflow

## Issues

- Every piece of work starts as an issue (use the templates).
- One issue = one deliverable. Add labels (see [.github/labels.md](../.github/labels.md)) and an assignee.
- Include acceptance criteria.

## Projects Board

Board: [PROJECT_BOARD_URL]

| Column | Meaning |
|--------|---------|
| Backlog | Triaged, not scheduled |
| Ready | Scoped, ready to pick up |
| In Progress | Someone is working on it |
| In Review | PR open |
| Done | Merged |

Move your own cards. Keep at most [N] items in progress per person.

## Labels

Apply at least one type label (`bug`, `enhancement`, `docs`), one area label (`frontend`, `backend`, `ai-tryon`) and a priority label.

## Pull Requests and Reviews

1. Branch from `develop` as `feature/<name>` or `fix/<name>`.
2. Open a PR linking the issue (`Closes #123`).
3. At least 1 approval; no direct pushes to `main`.
4. Reviewers respond within [N] working days.
5. Squash-merge once checks pass and conversations are resolved.

See [CONTRIBUTING.md](../CONTRIBUTING.md) for details.

## Communication

- Team chat: [CHAT_LINK]
- Stand-up / sync: [SCHEDULE]
