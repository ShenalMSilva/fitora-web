# API Design

Outline only. Base path: `/api`. Details to be added per endpoint.

## Conventions

- JSON request/response; [TODO: error format]
- Auth: [TODO: e.g. Bearer JWT]
- Versioning: [TODO]

## Auth

- `POST /auth/register`
- `POST /auth/login`
- `POST /auth/logout`
- `GET /auth/me`

## Products

- `GET /products`
- `GET /products/:id`
- `POST /products` (admin)
- `PUT /products/:id` (admin)
- `DELETE /products/:id` (admin)

## Cart

- `GET /cart`
- `POST /cart/items`
- `PATCH /cart/items/:id`
- `DELETE /cart/items/:id`

## Orders

- `POST /orders`
- `GET /orders`
- `GET /orders/:id`
- `PATCH /orders/:id/status` (admin)

## Payments

- `POST /payments/intent`
- `POST /payments/webhook`

## Virtual Try-On

- `POST /tryon` — upload photo + product, returns generated image
- `DELETE /tryon/:id` — delete stored photo/result

## Admin

- `GET /admin/users`
- `GET /admin/orders`
