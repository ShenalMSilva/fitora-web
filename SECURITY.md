# Security Policy

## Secrets and API Keys

- Never put API keys (OpenAI, payment, database, etc.) in frontend code.
- Never commit secrets. Use `.env` locally (git-ignored) and a secrets manager in deployment.
- The OpenAI API key is used **server-side only**; the frontend talks to our backend, never to OpenAI directly.
- If a secret is committed, treat it as compromised: rotate it immediately, then notify the team.

## Reporting a Vulnerability

Do not open a public issue. Report privately via:

- GitHub private vulnerability reporting (Security tab), or
- Email: [SECURITY_CONTACT_EMAIL]

Include a description, reproduction steps and potential impact. We aim to acknowledge reports within [N] business days.

## Handling User-Uploaded Photos

Virtual try-on processes personal images, which are sensitive.

- **Consent:** Show clear notice and obtain explicit consent before upload and before sending to a third party (OpenAI).
- **Minimal retention:** Do not store original or generated images long-term unless a feature requires it. Prefer deleting immediately after the result is delivered, or after a short TTL of [N] [HOURS].
- **Deletion:** Users must be able to delete any stored photos and results; account deletion removes them.
- **Validation:** Enforce file type and size limits, and strip metadata (e.g. EXIF/GPS) where possible.
- **Access:** Stored images are private, access-controlled and never served from public URLs.
- **Logging:** Never log image contents or user photos.
- **Third-party terms:** Review OpenAI's data usage and retention terms and reflect them in our privacy policy.
