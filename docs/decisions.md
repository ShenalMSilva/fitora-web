# Architecture Decision Records

Add new entries at the bottom. Never rewrite history; supersede instead.

Template:

```
## ADR-NNN: Title
- Status: Proposed | Accepted | Superseded by ADR-NNN
- Date: YYYY-MM-DD
- Context:
- Decision:
- Consequences:
```

---

## ADR-001: Use OpenAI image API server-side for virtual try-on

- **Status:** Accepted
- **Date:** [DATE]
- **Context:** Virtual try-on needs an image generation model. Calling the API from the browser would expose the API key and allow abuse.
- **Decision:** All OpenAI image API calls are made from the backend. The frontend sends the photo and product to our API only.
- **Consequences:**
  - The API key stays secret; rate limiting, auth and cost controls are enforced centrally.
  - The backend handles uploads, so we must implement validation, consent and retention rules (see [SECURITY.md](../SECURITY.md)).
  - Adds latency and backend load; try-on requests may need async handling.
