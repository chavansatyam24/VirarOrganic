# Virar Organics

A full-stack organic grocery storefront with an admin workspace and sales CRM. The client is a React/Vite app; the API is Express and MongoDB/Mongoose. MongoDB transactions are used for inventory reservations and order state changes, so the database must be a replica set (MongoDB Atlas qualifies).

## What is included

- Responsive storefront with searchable and category-filtered products, product details, a browser-persisted guest cart isolated from each signed-in account, customer registration/login, COD checkout and customer order history. Checkout recalculates prices and checks stock on the server.
- Admin and sales workspaces. Admins see live order, revenue, product, low stock, lead and follow-up data; sales users can manage CRM leads, notes and follow-up dates.
- Product create, update stock, archive, order status transitions, bulk enquiry lead capture and role checked REST routes.
- Short-lived HttpOnly access cookies, rotating hashed refresh sessions, CSRF checks, bcrypt password hashing, Zod validation, Helmet, exact-origin CORS and API/login rate limits.
- Razorpay order creation, Checkout signature verification, transactional raw-body webhook processing, idempotent event IDs, failed-payment stock release and automatic expiration of unpaid reservations.
- Product CRUD, archived product restoration, order search/status filters/details, CRM assignment/details/activity, and Asia/Kolkata dashboard/follow-up windows.
- No demo data is inserted automatically; registrations and business records are stored in the configured MongoDB Atlas database.
- Vercel SPA rewrite, Render service configuration and health endpoint.

## Stack and structure

React 18, Vite, React Router, Axios, Lucide, React Hot Toast, Express 4, Mongoose 8, MongoDB, JWT, bcryptjs, Zod and Razorpay.

```text
client/src/       React pages, context, API client and styling
server/src/       Express API and Mongoose models
README.md
```

## Product images

The current catalog photos are static files under `client/public/images/products` and are selected by product slug when a product has no custom image or still points at the old shared placeholder. Product `images` fields can store URL/path strings, while the image binaries remain outside MongoDB. This keeps the current ten-product catalog self-contained in the frontend deployment. S3 or another object store is only needed when staff must upload and manage images at runtime, or when multiple apps need centrally hosted media. MongoDB GridFS is available for binary storage but is not needed for this storefront.

## Local setup

Install Node.js 20+ and use MongoDB Atlas or a local replica set. Copy `server/.env.example` to `server/.env` and `client/.env.example` to `client/.env`, then set the values. At minimum set `MONGODB_URI`, a random `JWT_SECRET` of at least 32 characters, and the frontend `CLIENT_URL`. Never share the Atlas database password or commit `.env` files. From the repository root:

```sh
npm install
npm install --prefix server
npm install --prefix client
npm run dev
```

The storefront is at http://localhost:5173 and API at http://localhost:5000. API health: http://localhost:5000/api/health. The app does not load demo records on startup. Use MongoDB Compass or the app's registration flow to add actual data.

### MongoDB Compass setup

1. Install and open MongoDB Compass.
2. Use the Atlas connection URI from `server/.env` in Compass and connect. Do not share the URI or database password.
3. In the left sidebar choose **Create Database**. Enter `virar-organics` as the database and create a `products` collection. Create a `users` collection as well if you want to see it before the first user registers; MongoDB can create it automatically on first insert.
4. Add product documents from Compass with `name`, `slug`, `description`, `category`, numeric `price`, numeric `stock`, `images` (array), and `isActive: true`, or sign in as an admin and use the product editor. Never add plaintext passwords to `users`.
5. Register your own account in the app. Registration assigns the customer role. To provision your first admin, open the `users` collection in Compass and change only your account's `role` from `customer` to `admin`.

Collections may also be created automatically by Mongoose when the app first writes records. An empty collection does not populate the storefront.

## Environment

`server/.env`: `MONGODB_URI`, `JWT_SECRET`, `PORT`, `CLIENT_URL` (comma-separated exact origins if needed), `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `NODE_ENV`. Set `MONGODB_TEST_URI` only when running integration tests, and point it to a separate database whose name ends in `-test`.

`client/.env`: `VITE_API_URL` (public API base URL, including `/api`). No payment secret is sent to the client; Razorpay's public key ID is returned for Checkout.

## API and access

All API paths are prefixed `/api`. Browser authentication uses HttpOnly `vo_access` and `vo_refresh` cookies; unsafe requests also send the readable double-submit `vo_csrf` value in `X-CSRF-Token`. Access JWTs expire after 15 minutes, refresh tokens are random, hashed in MongoDB, rotated on refresh and expire after seven days. Logout revokes the stored session. Registration always creates a customer; the client cannot choose a role. Bearer tokens are accepted only when they contain a valid server session ID. Stored roles use the canonical values `admin`, `sales`, and `customer`; recognized legacy display labels such as `Sales Executive` are normalized to the canonical role at login or authenticated access.

| Routes | Access | Purpose |
| --- | --- | --- |
| `POST /auth/register`, `POST /auth/login` | Public | Customer account and session |
| `GET /auth/me`, `POST /auth/refresh`, `POST /auth/logout` | Any signed-in user | Session, refresh and logout |
| `GET /products`, `GET /products/:id`, `GET /categories` | Public | Active catalog, search, category and pagination |
| `GET /admin/products`, `GET /admin/categories`, `POST /products`, `PATCH /products/:id`, `POST /products/:id/restock`, `DELETE /products/:id` | Admin | List all product states, categories, create, edit, add received units to stock and archive |
| `POST /leads` | Public Bulk Order Enquiry form | Validated bulk enquiry to CRM lead; regular product orders do not create CRM leads |
| `GET /leads`, `GET /leads/:id`, `GET /leads/follow-ups`, `PATCH /leads/:id`, `POST /leads/:id/notes` | Admin, Sales | Search/filter/detail, assigned/unassigned CRM leads, allowed status transitions, notes and dates |
| `GET /admin/sales-users` | Admin | Sales assignment choices |
| `POST /orders` | Customer | Create COD or Razorpay order and reserve inventory |
| `GET /orders/mine` | Customer | Own order history only |
| `GET /orders`, `GET /orders/:id`, `PATCH /orders/:id/status` | Admin | Search/filter, order detail and controlled state transitions |
| `POST /payments/verify` | Customer | Verify Checkout HMAC for an owned order |
| `POST /webhooks/razorpay` | Razorpay | Verify raw-body webhook and apply captured payment |
| `GET /admin/dashboard` | Admin | Database-backed dashboard aggregates |
| `GET /health` | Public | Process and MongoDB readiness |

## Inventory and order consistency

Order creation runs within a MongoDB transaction and reserves each line with a conditional atomic update requiring `{stock: {$gte: quantity}}` while decrementing stock. If any line cannot be reserved, throwing from the transaction rolls back all prior decrements. Two simultaneous requests for the last unit therefore cannot both match the stock predicate. Order items snapshot the product name, image and price so product edits do not alter history.

Admins can use the product table's **Restock** action to add received units. The API validates a positive integer quantity and applies it with MongoDB `$inc`, so it adds to current stock without overwriting inventory changes made concurrently.

COD reservations happen at successful order creation. Online reservations happen before opening Razorpay and expire after 15 minutes if still unpaid. A minute worker and `payment.failed` webhook release inventory in a MongoDB transaction with the order and payment transition; a `stockRestored` guard prevents repeat restoration. A captured event arriving after cancellation/expiry is put into payment review and does not reopen the order or re-decrement stock. Paid-order cancellation is blocked until a refund/reconciliation workflow exists. MongoDB transaction support is required.

Reproducible concurrency check: start a MongoDB replica set, create a product with stock `1`, authenticate two customer sessions, then issue two near-simultaneous `POST /api/orders` requests each requesting quantity `1` for that product. Exactly one should return `201`; the other should return `409`, and the final stock should be `0`. A multi-item request where a later item is unavailable must leave stock for earlier items unchanged.

## Razorpay test lifecycle

Put the Razorpay **test mode** values in `server/.env`; do not put the API secret in `client/.env` or send it to the browser:

```env
RAZORPAY_KEY_ID=rzp_test_your_key_id
RAZORPAY_KEY_SECRET=your_test_key_secret
RAZORPAY_WEBHOOK_SECRET=your_separate_webhook_secret
```

The server accepts only a test key ID beginning with `rzp_test_`. Create a Razorpay dashboard webhook for `https://YOUR-PUBLIC-API-HOST/api/webhooks/razorpay`, subscribe to `payment.captured` and `payment.failed`, and enter that webhook's separate secret as `RAZORPAY_WEBHOOK_SECRET`. For local webhook tests, expose the local API with a temporary HTTPS tunnel and use its public URL; Razorpay cannot call `localhost`. Restart the backend after editing `server/.env`.

The API first reserves stock and creates an internal order, then creates a Razorpay order and persists its provider ID. Checkout HMAC verification is available when the browser returns; independently, the webhook handler verifies the HMAC over the untouched raw request body, validates amount/currency and order eligibility, records a unique event ID, and transitions payment/order in one transaction. Razorpay can update the order even if the customer closes the browser. Replayed event IDs are deduplicated by a unique index, and the payment/order state checks also prevent a second event ID or the browser verification path from appending another paid transition. Invalid signatures return 400. Delayed captures for released orders are flagged `review`; this app does not automatically issue refunds. Never use test credentials for live payments.

## Deployment

### Render API

Create a Node web service with repository root, build command `npm install --prefix server`, start command `npm start --prefix server`. Set the server environment variables above, use an Atlas replica-set URI, and set `CLIENT_URL` to the deployed Vercel origin. The health check path is `/api/health`.

### Vercel client

Import the repository, set the project root to `client`, framework preset Vite, build `npm run build`, output `dist`, and set `VITE_API_URL=https://YOUR-API-HOST/api`. `client/vercel.json` rewrites client-side routes to `index.html`. Set the API's `CLIENT_URL` to the exact Vercel domain.

Configure the Razorpay webhook URL as `https://YOUR-API-HOST/api/webhooks/razorpay` and subscribe to `payment.captured` and `payment.failed`. Create the initial admin through your controlled database setup, then create products and users through the application.

## Assessment responses

### A. Business email going to spam

Publish SPF authorizing the actual mail provider, enable DKIM signing and publish the provider's selector records, and publish a DMARC policy initially at `p=none` with aggregate reporting. Verify SPF/DKIM alignment with the visible From domain, review reports, then raise policy to quarantine/reject when legitimate sources pass. Keep DNS records within SPF's lookup limit, rotate DKIM keys, use consistent sender identity, handle bounces and complaints, and build sender reputation gradually. Configure reverse DNS/PTR and matching forward DNS for a self-hosted sending IP; managed providers generally handle this. Avoid purchased lists and sudden volume spikes.

### B. 502 during a sale

Check whether the API service is available and whether the reverse proxy/load balancer can reach the correct port. Probe `/api/health`, inspect proxy and application logs around the incident, and check process crashes, memory/CPU, connection pools, MongoDB availability and transaction errors. Compare traffic and latency with normal levels, restore service safely (rollback a bad release or restart only after capturing evidence), scale the constrained tier if appropriate, then do a root-cause review with an alert or capacity fix.

### C. What is unfinished

This is an assessment implementation, not a production-certified commerce system. The storefront uses fallback imagery until admins add image URLs; file upload/storage is not included. Delayed Razorpay captures are flagged for manual review, and refunds/reconciliation are not automated. A new deployment needs an administrator provisioned through a controlled database operation; there is no self-service admin bootstrap. The admin order view is capped at 250 records and does not yet have pagination. Delivery pricing, tax, email/SMS notifications, a distributed rate-limit store, and production observability are not included. Razorpay end-to-end behavior still requires real test credentials and a configured provider webhook.

## Verification

Run `npm test --prefix server` for the backend suite and `npm run build --prefix client` for the production client build. Unit tests cover Asia/Kolkata date boundaries. The database integration test, including concurrent last-unit orders, role permissions, stock restoration and webhook idempotency, runs only when `MONGODB_TEST_URI` points to a dedicated disposable database whose name ends in `-test`; the test drops that database. Use a MongoDB Atlas cluster or local replica set because standalone MongoDB does not support the transactions used here. No live deployment is claimed.
