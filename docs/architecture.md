# Architecture

## Overview

[PROJECT_NAME] is a client–server web application. The frontend renders the store; the backend owns business logic, data access, payments and all calls to the OpenAI API.

## Components

| Component | Responsibility |
|-----------|----------------|
| Frontend (`frontend/`) | UI, cart, checkout, photo upload for try-on |
| Backend (`backend/`) | REST API, auth, orders, payments, try-on orchestration |
| Database | Users, products, orders, try-on metadata |
| Object storage (optional) | Temporary try-on images |
| OpenAI image API | Generates the try-on image |
| Payment provider | Handles payments |

> TODO: Fill in concrete technologies once the stack is confirmed.

## Virtual Try-On Data Flow

```mermaid
sequenceDiagram
    actor User
    participant FE as Frontend
    participant BE as Backend
    participant OAI as OpenAI Image API

    User->>FE: Select product, upload photo (with consent)
    FE->>BE: POST /api/tryon (photo, productId)
    BE->>BE: Authenticate, validate file, load product image
    BE->>OAI: Image request (server-side API key)
    OAI-->>BE: Generated image
    BE-->>FE: Try-on result
    FE-->>User: Display result
    BE->>BE: Delete temporary files per retention policy
```

## Key Principles

- The OpenAI API key never leaves the backend.
- User photos are processed with minimal retention (see [SECURITY.md](../SECURITY.md)).
- Decisions are recorded in [decisions.md](decisions.md).
