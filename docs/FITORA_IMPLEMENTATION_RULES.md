# FITORA implementation rules

1. Always audit the relevant existing module first, including callers, API authorization, stored data and tests.
2. Leave fully working features unchanged.
3. Fix broken or incomplete features after recording the defect and expected behavior.
4. Implement only missing functionality within the requested scope.
5. Reuse existing components and database schema where possible.
6. Use safe, non-destructive database migrations. Back up and validate a copy first. Preserve SQLite records, product images, uploaded photos and generated previews. Inspect existing data before adding constraints.
7. Test the module after changes with meaningful tests and appropriate type/lint checks. Mock external AI/payment services.
8. Keep the application runnable. Record configuration requirements and failures honestly.
9. Never make paid API calls without explicit permission. Never print, commit or expose credentials.
10. Do not automatically push changes to GitHub.
11. Preserve current colors, typography, layouts, assets and component behavior unless a design change is explicitly requested.
12. Preserve unrelated local changes. Existing checkout is develop, while the requested branch is development; resolve this discrepancy before branch changes.
13. Do not run seed/import scripts on live data during an audit. Current startup seed behavior needs review before product editing.
14. Distinguish code-inspected, test-verified and browser/live-service-verified behavior. A rendered control is not evidence that its workflow works.
15. Update the feature audit and progress record after scoped implementation. No new modules are authorized by this initial audit task.
