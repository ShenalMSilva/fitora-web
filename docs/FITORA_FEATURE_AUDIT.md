# FITORA feature audit

Initial audit date: 2026-11-22. Follow-up admin analytics/audit audit: 2026-11-23. Scope: existing local working tree at E:/Dasantha.
Repository remote: https://github.com/kadasantha/fitora-web.git.
Requested branch: development. Actual local branch: develop. No checkout, clone, fetch, reset, or push performed. The working tree contains substantial untracked application code and modified tracked configuration/documentation; the audit describes local files, not a verified remote branch snapshot.

## Evidence and status definitions

Completed means implemented and supported by inspection and, where stated, existing automated tests. Partial means a functional subset exists. Broken means a reproducible defect or code-level contradiction exists. Missing means no implementation was found. Implemented/unverified means code exists but has no direct behavioral verification in this audit. UI presence alone is not proof.

Inspected all page entry points, API handlers, component modules, lib modules, database initialization, scripts, configuration, and existing test definitions. Read live SQLite table names through a read-only connection. No customer records, credentials, photos, previews, or key values were printed. Tests use disposable OS temporary databases and fake/mocked AI responses. No paid AI calls were made. Browser interaction, production deployment, real payment processing, and real AI output quality remain unverified.

## Feature inventory

| Area / feature | Existing route or implementation | Status | Missing functionality / limitation | Required action |
|---|---|---|---|---|
| Customer registration/login/logout | /register, /login; /api/auth/register, /login, /logout, /me | Completed core; tested auth | No email verification, forgotten-password recovery or MFA; registration race can return generic error | Preserve core; implement recovery only in a later scoped task |
| Customer sessions and authorization | lib/store.ts; StoreSession; lib/http.ts | Completed core; tested role/ownership subsets | Session inventory/revoke UI missing; login trusts forwarded IP headers and needs trusted-proxy policy | Add focused session/proxy tests before deployment changes |
| Customer favorites / wishlist | Header/product popups; GET/PUT /api/favorites; GET/PUT/POST /api/wishlist | Completed core; isolated service-tested | No guest wishlist; browser popup flow still unverified | Preserve authenticated wishlist and ownership checks |
| Customer cart | /cart, header popup; GET/POST/PATCH/DELETE /api/cart | Completed; service-tested | Guest cart uses a 30-day HttpOnly cookie and hashed SQLite token; guest checkout requires sign-in and merges available items; coupon integration is not implemented | Preserve backend price/stock validation; verify cart interactions in a browser before release |
| Customer profile/delivery | Account popup and checkout | Service tested | Checkout accepts owned saved addresses and snapshots delivery details. | Preserve address ownership and default synchronization. |
| Customer password change | Popup; POST /api/account/password | Implemented/unverified | No forgotten-password flow; session rotation lacks direct regression test | Test current-password validation and session revocation |
| Customer account/orders | /account, /account/orders; GET /api/account/orders; POST /api/account/orders/[id]/cancel | Completed account navigation; order cancellation/service tested | Popup order history still shows a compact order summary | Reuse existing order services; add richer detail only with order-module scope |
| Admin dashboard/access | /admin; GET /api/admin/analytics?view=dashboard | Completed; SQL backed and tested | Starter catalogue entries are included in product count and explicitly labeled; browser view not verified | Preserve permission guard and live SQLite totals |
| Staff provisioning | /admin/staff; /api/admin/staff | Service tested | Staff creation, profile edits, role assignment, permission restrictions, activation, tasks and activity. | Preserve role boundaries and session revocation. |
| Staff workspace/order queue | /staff; /api/staff/workspace; /api/staff/orders | Service tested | Searchable, paginated queue and assignment visibility for processors and delivery staff. | Preserve server-side assignment checks. |
| Products browsing/search | /, /shop?q=&category=&product=; /api/store/products | Completed service/UI; browser unverified | Server-side search includes name/description/SKU with category, gender, size, colour, brand, material, stock, price sorting and pagination; merchandising remains admin-entered | Preserve; browser-test query/filter combinations |
| Product detail/Fit On popups | components/shop.tsx; layout global popup host | Completed service/UI; browser unverified | Gallery thumbnails, zoom-on-hover, related styles, sale price and variant availability are implemented; focus/mobile behavior still needs browser verification | Verify popup entry/close/focus on desktop and mobile |
| Product drafts/publish | /admin/products; GET/POST/PATCH/POST /api/admin/products/[id] | Completed core; browser/unmanaged upload unverified | Full metadata/flags, duplicate, archive/restore and safe publication are implemented; no hard delete by design | Preserve archive-first workflow; browser-test admin CRUD |
| Product size charts | Product.sizeChart; popup; admin editor | Completed service/UI; browser unverified | Validated size-chart rows and per-size/per-colour variants are persisted; values remain admin-supplied, not body-calibrated | Verify chart editing and narrow responsive dialog |
| Public legacy catalog | GET /api/products | Fixed; service-tested | Now uses the same published/archived storefront projection | Preserve publication regression test |
| Inventory | /admin/inventory; /api/admin/inventory/operations | Service tested | Variant search, stock thresholds, attributed movements, receiving, adjustments and damage supported. Browser workflow pending verification. | Preserve reservation guards and request deduplication. |
| Suppliers and purchase orders | /admin/inventory; /api/admin/inventory/operations | Service tested | Supplier records, expected delivery, line quantities and partial or full receiving. Damaged arrivals stay out of sellable stock. | Preserve purchase history when deactivating suppliers. |
| Orders | /checkout; /staff; /api/account/orders/[id] | Service tested | Address and price snapshots, stock reservations, customer details, invoice and packing slip downloads. | Preserve atomic order and inventory updates. |
| Payments | COD, BANK_TRANSFER, development simulation; /api/admin/orders/[id]/payment | Service tested | Optional private image proof, manual verification and prepaid dispatch guard. No gateway or coupon engine configured. | Configure bank transfer instructions and verify proof upload in a browser before release. |
| Discounts, coupons and promotions | /api/checkout/promotion; /admin/promotions | Completed core; service-tested | Coupon/automatic discounts and product flags are editable. Homepage artwork now has a separate SQLite-backed CMS. | Preserve transaction checks; browser-test admin and checkout flows. |
| Shipping | /staff and checkout | Service tested | District rates, shipment assignments, courier and tracking details, shipment events, failed attempts and COD collection. | External carrier integration is outside the prototype. |
| Returns/exchanges | Customer order details; /staff/returns | Service tested | Owned delivered and paid orders support return requests, evidence, approval, inspection, restocking, exchanges and confirmed manual refund records. | Keep payment execution external for this prototype. |
| Product reviews | Product quick view; GET/POST /api/store/products/[id]/reviews; /admin/reviews; /api/admin/reviews | Completed core; service-tested | Verified reviews require a customer-owned paid, delivered line; edits are allowed while pending or after rejection; only approved reviews affect public averages. Browser moderation flow not separately exercised. | Preserve purchase ownership and admin-only moderation checks. |
| Customer support | Customer account popup; /staff/support; /api/support/tickets | Completed core; service-tested | Ticket categories, priority, replies, assignment, escalation, status history and ownership checks persist in SQLite. No paid email service is configured or required. Browser flow not separately exercised. | Preserve ticket ownership, assignment authorization and history. |
| In-app notifications | Header bell/popup; GET/PATCH /api/notifications; StoreNotification | Completed core; service-tested | Customer order/payment/dispatch/delivery/return/review/support updates, staff assignments, support queue and low-stock alerts persist with per-user unread state. Notifications are in-app only. | Preserve user ownership and no-store responses; add new event hooks with future modules. |
| AI photo/profile | /settings and account popup; /api/profile, /photo, /base, /mask | Partial | Profile ownership scoping exists; no direct multi-customer media isolation tests; generated preparation may be rejected; original fallback exists | Add isolation tests and preserve original fallback |
| AI try-on and administration | POST /api/try-on; GET /api/try-on/[id]; /admin/ai; GET/PATCH /api/admin/analytics | Generation remains partial; admin metadata view implemented and tested | Model/output quality remains unverified; cost is unavailable where provider response has no verified charge; no guarantee of exact body dimensions | Preserve no-secret/no-photo reporting; paid trial needs permission |
| AI lower garments | ai.ts bottoms prompt; tryon.ts category dispatch | Partial/unverified | Existing quality verifier assumes trouser parsing; shorts coverage threshold is heuristic | Add mocked bottoms tests and approved quality evaluation |
| AI result cache/download | TryOnResult; media.ts; before/after UI | Completed legacy subset; tested | Private-reference cache omits original hash/prompt revision for direct/bottoms changes; results can become stale after prompt changes | Version cache inputs and test profile isolation |
| AI legacy masks/compositing | fitting-base.ts, images.ts, segmentation.ts, /api/profile/mask | Partial; pixel/alignment tests | Legacy path coexists with private reference; current UI does not expose mask editor | Preserve tested functions; document supported path |
| Reports | /admin/reports; GET /api/admin/analytics?view=reports | Completed core; actual SQL and isolated-database tested | Browser reports and large-range performance not verified; stock movement view is limited to 500 rows and detail exports should be range-filtered | Preserve server date validation, permissions and formula-safe CSV export |
| Admin audit logs | /admin/audit; GET /api/admin/analytics?view=audit | Completed core; isolated-database tested | Legacy historical sources are combined where available; audit schema has no pruning/retention tool | Preserve append-only usage, admin-only access and safe-field allow-list |
| Website content and store settings | /admin/content; /api/admin/content; /api/store/content; /content/[slug] | Implemented in code and isolated-service tested | Browser admin/public flows and image upload validation need live UI verification; currency is LKR-only until conversion support exists | Preserve publication filtering, upload validation and existing shipping/product records; verify homepage and footer after edits |
| Settings / security / privacy | Profile, addresses, password, fitting settings and account deactivation popups; /api/account/deactivate; /admin/content | Customer settings completed; store content/settings implemented | No user-facing session list or notification preferences backend; no FX conversion | Preserve soft deactivation and LKR pricing semantics; verify page/contact settings in browser |

## Database and migration audit

Read-only live schema originally listed 21 application tables. The catalogue module adds five additive tables:
StoreCategory, StoreBrand, StoreCollection, StoreProductImage and StoreAddress. Existing tables remain in place:
UserProfile, Product, TryOnResult, FittingBase, PrivateFittingBase, PrivateFittingBaseByProfile,
StoreUser, StoreSession, StoreFavorite, StoreDeliveryProfile, StoreAddress, StoreRateLimit, StoreProductMeta,
StoreVariant, StoreCart, StoreCartItem, StoreGuestCart, StoreGuestCartItem, StoreOrder, StoreCheckoutKey, StoreOrderItem,
StoreStockReservation, StoreInventoryMovement, StoreOrderHistory, plus StorePasswordReset from auth.

This module adds `StoreNotification` during store initialization and lazily creates `StoreReview`, `StoreSupportTicket`, `StoreSupportEntry`, `StoreContentMedia`, `StoreContentItem`, `StoreContentPage`, `StoreSiteSetting` and `StoreAuditLog` with `CREATE TABLE IF NOT EXISTS`. `TryOnResult.cacheHits` is added only when absent. Content and settings rows use INSERT OR IGNORE defaults. Existing product merchandising metadata and `StoreShippingRate` are reused. These additions preserve existing records; no existing table or media record is deleted or rewritten.

Initialization/migrations live in lib/db.ts and lib/store.ts, not a versioned migrations directory. CREATE IF NOT EXISTS and column introspection support additive changes. WAL is enabled; storeDb enables foreign keys. Order item snapshots, reservation constraints, transaction.immediate() stock changes and checkout idempotency are present.

High-priority risks:
1. db() invokes seed() on connection initialization. The Product seed is now insert-only, so built-in records are created without overwriting later admin names, descriptions, prices, category, images, sizes, charts or tryOn values. Other import scripts still require an explicit data review before use.
2. Legacy PrivateFittingBase is copied with INSERT OR IGNORE on each initialization. Retained legacy rows can reappear in scoped storage after deletion/restart. Needs an explicit one-time migration marker and privacy regression test.
3. UserProfile.ownerUserId has no uniqueness constraint. Audit duplicates before any unique-index migration. AsyncLocalStorage falls back to profile 1, so all private routes must keep explicit user scope.
4. No migration ledger, rollback procedure or backup verification is implemented. Prepare backups and test migrations on a disposable copy before schema work.
5. New StoreVariant rows start at zero stock. Out-of-stock UI is expected until legitimate stock receiving occurs; never invent stock to make UI look populated.

## Authentication and AI safeguards

Passwords use salted scrypt with timing-safe verification. Sessions use random tokens with SHA-256 hashes, 30-day expiry, HttpOnly/SameSite Lax cookies and production Secure cookies. Password change revokes prior sessions and creates a replacement. Mutating endpoints reject cross-origin/cross-site requests. Authorization is checked in API handlers; customer order/cart ownership is enforced in service queries.

AI calls occur server-side through ai.ts. maxRetries=0, timeout, error mapping, upload normalization, media filename validation and per-profile running-generation checks exist. Private reference images are BLOBs; uploaded originals and previews live in data/media. Original-photo replacement intentionally invalidates/removes existing profile media during normal app use; this audit did not invoke those actions. Body/garment verification is heuristic. Measurements currently supply demo size suggestions, not calibrated pixel-to-body or physical-fit guarantees.

## Design system to preserve

Source of truth: src/app/globals.css and existing components. Colors: ink #20241e, paper #f7f6f1, line #dadbd1, muted #575d53, accent #d4e3a8; white/cream editorial surfaces and dark green actions. Body typography is Segoe UI/system sans; editorial titles use Georgia. Preserve centered FITORA wordmark, category navigation, responsive product grids, image-first two-column product dialogs, account dropdown, native dialog popups, size selector, favorites, fitting comparison and existing generated assets in src/assets/storefront. CSS contains accumulated overlapping declarations and generic table min-width rules; the size-guide override is present. Avoid global cleanup before browser regression checks.

## Recommended implementation order

1. Resolve branch provenance with owner before any checkout/push; preserve the dirty local application. Record baseline and reconcile stale tests.
2. Fix data lifecycle hazards: startup seed overwrites, one-time private-base migration, profile isolation, publication leakage and AI cache versions.
3. Verify customer popup flows, account/password/favorites isolation, size-chart responsiveness and production build on a disposable database.
4. Complete product editing, actual size charts and audited inventory adjustment/history using existing tables.
5. Complete payment/cancellation/dispatch and reservation expiry rules; add COD reconciliation and order detail parity.
6. Add shipping tracking and delivery exceptions.
7. Implement returns/refunds with explicit stock and payment transactions.
8. Add reports based on reconciled inventory/payment/order data.
9. Add password recovery and operational notification preferences. Evaluate real AI outputs only with explicit paid-call permission.
10. Verify the new website content and store settings surfaces in a browser, including validated image uploads, homepage publication, footer/contact propagation, and saved shipping changes.

## Follow-up audit: dashboards, reports and administrative history (2026-11-23)

Added dashboard, dated reports, AI usage administration and a unified audit view. Dashboard sales use paid non-cancelled orders less explicitly recorded manual refunds; order/customer/product/staff/low-stock/return/AI totals use live SQLite records. Starter catalogue content is called out in the UI. Reports group paid sales by day/week/month and include products, statuses, stock snapshots/movements, new customers, best sellers, categories and generation outcomes. Server endpoints enforce report permissions and date bounds; CSV cells are quoted and string formula prefixes are neutralized.

`StoreAuditLog` is append-only through application code and is created additively. Existing activity, order history, inventory and shipment events are combined where central audit records do not already represent the same action. Role/staff changes, product edits, inventory, order/payment/fulfillment, return/refund, CMS/store configuration and shipping-rate changes are logged. Change payloads use an explicit non-sensitive field allow-list. AI administration exposes the configured model name, attempt/result/cache counts, token counts when stored, sanitized errors, current daily limit, and makes no cost claim absent a verified charge. It never includes credentials or fitting photos. The daily cap is 0/unlimited by default, configurable by admins, and only applies when explicitly configured.

Verification: `scripts/admin-analytics.test.ts` tests real SQLite dashboard/report calculations, date bounds, stock movement reporting, model/history usage redaction, generation limit enforcement, audit search/redaction, role-change history and customer authorization. Full-suite, TypeScript and ESLint results are recorded in `FITORA_PROGRESS.md`. No paid AI requests or live database deletion were performed.
