# Contributing

## Branching Model

| Branch | Purpose |
|--------|---------|
| `main` | Stable, release-ready. No direct pushes. |
| `develop` | Integration branch. Features merge here first. |
| `feature/<name>` | New functionality, branched from `develop`. |
| `fix/<name>` | Bug fixes, branched from `develop` (or `main` for hotfixes). |

Examples: `feature/cart-page`, `fix/checkout-total`.

## Commit Messages

We follow [Conventional Commits](https://www.conventionalcommits.org/): `<type>(optional scope): <description>`

Types: `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`, `ci`.

```
feat(cart): add quantity update
fix(auth): handle expired token
docs: update API outline
chore: initial project foundation files
```

## Pull Request Process

1. Branch from `develop`; keep PRs small and focused.
2. Rebase or merge `develop` before opening the PR.
3. Fill in the [PR template](.github/PULL_REQUEST_TEMPLATE.md) and link the issue.
4. Request review. **At least 1 approval** is required.
5. All checks must pass and conversations be resolved.
6. Merge via the GitHub UI (squash preferred). Authors do not merge their own unreviewed work.

**Never push directly to `main`.**

## Review Rules

- Review within [N] working days.
- Be specific and constructive; approve only what you have understood.
- Check for exposed secrets, missing validation and untested paths.

## Code Style

- Follow [.editorconfig](.editorconfig).
- [TODO: linter and formatter, e.g. ESLint + Prettier] must pass before review.
- Clear names, small functions, no commented-out code.

## Testing

- New features and bug fixes include tests where practical.
- Run the full test suite locally before opening a PR: [TODO: test command].
- Describe manual testing in the PR when automated tests do not cover it.

## Security

Never commit secrets. See [SECURITY.md](SECURITY.md).
