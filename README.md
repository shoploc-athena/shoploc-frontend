# shoploc-frontend

> Web application of **ShopLoc**, a multi-city local commerce platform with click & collect, loyalty and merchant tools.

![Node](https://img.shields.io/badge/Node.js-LTS-brightgreen)
![React](https://img.shields.io/badge/React-Vite-blue)

## Table of contents

1. [About](#about)
2. [Tech stack](#tech-stack)
3. [Getting started](#getting-started)
4. [Available scripts](#available-scripts)
5. [Configuration](#configuration)
6. [Project structure](#project-structure)
7. [Tests and quality](#tests-and-quality)
8. [Offline support (PWA)](#offline-support-pwa)
9. [Branching and commits](#branching-and-commits)
10. [Eco-design](#eco-design)
11. [Security](#security)
12. [Project status](#project-status)
13. [Team](#team)

## About

ShopLoc connects customers, local merchants, the city hall and the merchants' association. The platform is split into microservices, each living in its own repository. This repository contains the **web front end**. It talks to the back-end services through a single entry point (the gateway) under the `/api` path.

| Repository | Purpose |
|---|---|
| `user-service` | Accounts, roles, authentication, loyalty |
| `store-service` | Shops, catalogue, stock, favourites |
| `order-service` | Cart, orders, payment, pick-up |
| `notification-analytics-service` | Notifications, statistics and reports |
| `shoploc-frontend` | **This repository** |
| `shoploc-infra` | Docker Compose, diagrams, shared documentation |

## Tech stack

| Area | Choice |
|---|---|
| Runtime and package manager | Node.js (LTS), npm |
| Build tool | Vite |
| UI | React |
| State management | Redux Toolkit |
| Routing | React Router |
| Offline support | Workbox (through `vite-plugin-pwa`) |
| Tests | Vitest, Testing Library, axe-core |
| Static analysis | ESLint |
| Container | Docker (multi-stage build) with nginx |
| CI/CD | GitHub Actions |

## Getting started

### Public catalogue

The home page (`/`) reads `GET /api/products` (store-service). The answer is a
Spring Page: the catalogue shows its `content` (the first page, 20 articles).
For each article:

- the price from `priceCents`, formatted with `formatPriceCents`
  (`src/features/articles/prices.js`, shared with GLOP-150): 420 gives `4,20 €`;
- the first image served by the API (URL starting with `/api/`; an external
  address is never loaded, so it cannot track visitors), with `loading="lazy"`,
  96 × 96 reserved and `alt=""` because the name is shown next to it, or a
  neutral placeholder;
- « En rupture de stock » when `inStock` is false.

### GLOP-95 design prototype

The home page (`/`) displays the API-connected catalogue. The link
**Prototype de commande** opens `/prototype/commande`, a design prototype,
not a working checkout. Use the screen selector and the four preview states
to review the cart, payment, confirmation, order history and order detail.
All data and actions are simulated locally; no backend, payment provider or bank
card details are required. Reset the demo to repeat the checkout flow.

See the [GLOP-95 design handoff](design/GLOP-95.md) for the screen/state matrix,
accessibility annotations, provisional business rules and pending PO sign-off.

### Prerequisites

- Git
- Node.js `22.22.2+` (22.x), `24.15.0+` (24.x), or `26+`, and npm.
  These are the versions supported by jsdom 31; Node 23 and 25 are not in its engine range.
- A running `user-service` (port 8081), needed to log in
- A running `store-service` (port 8080) for the API-connected catalogue only; not required for the GLOP-95 prototype

### Run locally

```bash
git clone https://github.com/shoploc-athena/shoploc-frontend.git
cd shoploc-frontend
npm install
npm run dev
```

The application is available at `http://localhost:5173`. In development, Vite forwards `/api/users` to `http://localhost:8081` and every other `/api` path to `http://localhost:8080` (see `vite.config.js`).

## Available scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Build the application for production (`dist/`) |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | Run the static analysis (ESLint) |
| `npm test` | Run component tests and automated axe accessibility audits |
| `npm run test:coverage` | Run the same suite and generate coverage for SonarCloud |

## Configuration

The application calls the ShopLoc API with relative URLs (`/api/...`), so it needs no configuration. In production, the gateway (nginx) forwards `/api` to the back-end services. In development, the Vite proxy forwards `/api/users` to user-service (port 8081) and every other `/api` path to store-service (port 8080). It does not route `/api/cart` and `/api/orders` to order-service: use the gateway for them. Address suggestions also call the public external service described below; no API key is required.

Never commit secrets. Local environment files (`.env`, `.env.*`) are ignored by Git.

### Article image gateway

The nginx gateway forwards `/api/articles/` to `store-service`, preserving the
path and query string. This allows the public catalogue to load image URLs
returned by the backend. The backend only serves published article images on
this public route.

For `/api/stores/{storeId}/articles/{articleId}/images`, nginx allows a request
body of up to 3 MiB, including multipart overhead. Other routes keep their
existing limit. The backend remains responsible for enforcing its 2 MiB file
limit, JPEG/PNG content and maximum of three images per article.

Merchants can add one JPEG or PNG image at a time to an existing article from
the article list. Deletion is not yet available in the interface. Listing
existing images and securely previewing images of unpublished articles require
backend support.

### Login rate limit (GLOP-153)

The gateway slows down repeated login attempts on `/api/users/auth/login`:
5 attempts per minute for each client address, with a burst of 5
(`limit_req zone=login burst=5 nodelay`). A quick series therefore lets the
first 6 attempts through; the next ones get `429` from nginx, without calling
`user-service`. Other `/api/users` routes are not limited. The login location
sets `X-City` again, so a header sent by the browser is still replaced.

## Project structure

```text
shoploc-frontend
├── .github/                  # CI workflows, PR template, Dependabot
├── design/                   # Design prototype notes (GLOP-95)
├── public/                   # Static files
├── scripts/                  # test-gateway.mjs: checks the nginx gateway in a container
├── src/
│   ├── app/                  # Redux store, API client, navigation
│   ├── features/             # One folder per feature (slice, components, tests)
│   │   ├── admin/            # Admin layout, menu and home (loaded on demand)
│   │   ├── articles/         # Merchant articles, stock and image upload
│   │   ├── auth/             # Login, merchant registration, password change, session
│   │   ├── merchantRequests/ # Review of merchant requests by the association
│   │   ├── orders/           # Order screens prototype (does not call the API yet)
│   │   ├── products/         # Public catalogue
│   │   └── stores/           # Store profile, address, map, opening hours
│   ├── test/                 # Shared Vitest setup and axe audit helper
│   ├── App.jsx
│   └── main.jsx
├── Dockerfile
├── nginx.conf                # Gateway: routes /api/* and sets the city header
├── index.html
├── vite.config.js
└── package.json
```

## Tests and quality

```bash
npm run lint
npm test
npm run test:coverage
npm run build
```

CI runs the linter, the test suite with coverage (`npm run test:coverage`), and the build on every pull request targeting `develop` or `main`.
The coverage command uses Vitest's V8 provider and writes `coverage/lcov.info` for SonarCloud.
Component tests cover catalogue and store-detail loading, empty, error, and success states; axe audits run in the same Vitest job.
Connected catalogue tests also cover pending requests, empty and populated API responses, HTTP errors, and network failures using a fresh Redux store and mocked fetch requests. No running backend is required.
For GLOP-159, the GLOP-95 prototype stays in coverage: tests exercise cart totals,
pickup slots, both simulated payment methods, confirmation, order tracking,
cancellation, and recovery from preview errors. The SonarCloud threshold is unchanged.
The JSDOM axe audit excludes color contrast because JSDOM does not render layout; browser-based contrast checks and manual accessibility review remain necessary.
The pipeline (`.github/workflows/ci.yml`) also builds the Docker image. On every push to `develop` and `main`, it publishes the image to the GitHub Container Registry (`ghcr.io/shoploc-athena/shoploc-frontend`), tagged with the branch name and the commit SHA (`latest` for `main`).

The gateway test runs after the Docker build in CI. To run it locally with
Docker available:

```bash
docker build -t shoploc-frontend .
node scripts/test-gateway.mjs
```

It uses an isolated container and a simulated upstream to check routing, city
headers, request-size limits and the login rate limit; it does not test the
real services.

## Offline support (PWA)

The application caches its static files with a Workbox service worker, so it loads faster and works partly offline. API calls (`/api`) are never cached by the service worker. This also reduces network requests, which is part of our eco-design approach.

## Branching and commits

- `main`: stable code, protected, changes only through pull requests.
- `develop`: integration branch.
- `feature/<JIRA-KEY>-short-description`: one branch per task.
- Commits follow [Conventional Commits](https://www.conventionalcommits.org/), for example `feat(products): display the product list [GLOP-40]`.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the full workflow and review rules.

## Eco-design

This project follows the French [RGESN](https://ecoresponsable.numerique.gouv.fr/publications/referentiel-general-ecoconception/) guidelines: lightweight pages, system fonts, no infinite scroll, few third-party libraries, cached static files, and lightweight container images.

## Security

See [SECURITY.md](SECURITY.md) to report a vulnerability. Dependencies and GitHub Actions are monitored by Dependabot, and secrets are protected by GitHub secret scanning.

## Authentication and role navigation (GLOP-143)

The login form calls `POST /api/users/auth/login` with `email` and `password` and
reads the `accessToken` returned by user-service. Its JWT payload supplies `role`,
`permissions`, and `exp` for display only: services remain responsible for
validating signatures and enforcing authorization.

The Redux `auth` slice stores the token in memory only. There is no browser
storage, cookie persistence, or refresh token; reloading the application requires
logging in again. Redux DevTools are disabled to avoid recording the token.
Do not add request or Redux logging that exposes credentials.

| Route | Access |
|---|---|
| `/`, `/login`, `/register/merchant` | Public |
| `/prototype/commande` | Public, unchanged design prototype |
| `/change-password` | Logged-in users; required first when the session is restricted (see GLOP-165 below) |
| `/merchant/*` | `MERCHANT` |
| `/admin/*` | `ASSOCIATION` (the merchant requests pages also need `VALIDATE_MERCHANTS`) |

The merchant landing page links to its store profile; the admin area is described
in the GLOP-156 section below.

### Merchant store profile (GLOP-147)

The protected route `/merchant/store` provides the create/edit profile form. It
loads `GET /api/stores/mine`, creates with `POST /api/stores`, and updates with
`PUT /api/stores/{id}` using the returned `version`. The form validates the
profile fields, announces errors and character counts accessibly, and asks the
merchant to reload after a `409` conflict. After a successful save, the form
closes and can be reopened with “Modifier le profil”.

The create, load and update endpoints are available in the merged
`store-service` GLOP-137 changes. The address now offers suggestions as part of
GLOP-148; manual address and optional GPS entry remain available. Component tests
use mocked API responses, so real backend integration and browser accessibility
checks remain separate from these tests.

### Opening-hours validation (GLOP-149)

`validateOpeningSlots` in `src/features/stores/openingHoursValidation.js`
validates one day's array of `{ openTime, closeTime }` values in `HH:mm` format.
An empty array represents a closed day. Up to four same-day ranges are allowed;
closing must be later than opening, and ranges cannot overlap. Adjacent ranges
are accepted. The result contains one French error message per invalid range
and an empty string per valid range, in the same order as the input.

The protected route `/merchant/store/hours` loads and saves the store's hours
through `GET` and `PUT /api/stores/{id}/opening-hours`; the merchant profile links
to this dedicated editor. The PUT replaces the full week; closed days have no
ranges. The editor converts its grouped days to the flat API list and reports
loading or saving failures without claiming success. These endpoints are provided
by store-service (GLOP-138).

### Merchant address suggestions (GLOP-148, PR 1)

The address field searches the public
[Geoplateforme geocoding service](https://cartes.gouv.fr/aide/fr/guides-utilisateur/utiliser-les-services-de-la-geoplateforme/geocodage/)
at `https://data.geopf.fr/geocodage/search`. Searches require at least three
characters after trimming leading and trailing spaces, start 300 ms after the last
keystroke, and request at most five suggestions. Shorter input displays guidance
instead of triggering a search. Loading an existing profile does not trigger a
search. New input, dismissal, saving or leaving the page cancels the previous
search; late responses are ignored.

Only the typed address and a fixed result limit are included in the request URL.
The request sends no ShopLoc token, cookies, other profile fields or page referrer.
The service still receives the visitor's IP address and normal browser request
metadata. Requests use a separate service, not the authenticated ShopLoc API client.

Use the up/down arrows and Enter, or click a suggestion, to fill the address and
both GPS fields. Suggested and marker coordinates use six decimal places; manual
coordinates accept at most six and are sent to ShopLoc as numbers when the
profile is saved. Editing the address manually clears
both coordinates, including coordinates previously loaded or entered manually;
they can then be entered again or filled by choosing a suggestion. Escape or
leaving the field closes the list. Empty results and search failures are announced
without preventing manual entry or saving an otherwise valid profile.

When both coordinates are valid, an OpenStreetMap map displays a draggable marker;
manual coordinate fields provide a keyboard alternative. Without coordinates,
the form warns that the store's position cannot be used.
Leaflet provides the map and marker, and React-Leaflet integrates them with React.
Map tiles are requested from OpenStreetMap, which receives the visitor's IP address
and normal browser request metadata.

Service, component and form-integration tests simulate external responses;
they require neither the geocoding service nor a running backend:

```bash
npm test -- src/features/stores/addressSearch.test.js src/features/stores/AddressPicker.test.jsx src/features/stores/StoreProfilePage.test.jsx --maxWorkers=1
```

The axe checks do not assess rendered contrast or mobile layout; verify those
in a browser before merging.

### Authentication session handling

The shared client in [apiClient.js](src/app/apiClient.js) attaches the bearer to
relative `/api/` requests and disables cookies, response caching, and redirects.
A service `401` clears the current session and sends the user to `/login` with
“Votre session a expiré”. A login `401` instead reports invalid credentials.
For a refused merchant request (`403` with `merchantRequestStatus: "REFUSED"`),
the login page displays the refusal reason returned by user-service.
Responses from an older session cannot clear a newer session.
The session is also cleared at JWT expiry, including when a suspended tab
regains focus or visibility. Logout clears it explicitly.

Navigation exposes only the appropriate role's entry point. Route changes move
focus to the main heading, and the application layout provides a skip link.
These controls do not replace backend authorization.

In local development, Vite forwards `/api/users` to `http://localhost:8081`
(user-service) and other `/api` paths, including `/api/products`, to
`http://localhost:8080` (store-service). For full-stack integration, the gateway
normally serves as the single API entry point.

Component tests cover login errors, role and permission checks, logout, session
expiry, service `401` handling and axe audits. JWT decoding tests cover
malformed, valid and expired tokens, built with the `makeToken` helper in
`src/test/authToken.js` (unsigned, no secret).

### Password change at first login (GLOP-165)

An account whose password was chosen by someone else, such as the association account
created at start-up, must change it at its first login. The login answer contains
`passwordChangeRequired: true`; the session is then restricted: `LoginPage` sends the user to
`/change-password`, `ProtectedRoute` refuses every other protected page, and
`PasswordChangeGuard` redirects any other page, public ones included, to that route.

`ChangePasswordPage` asks for the current password, the new one (12 to 72 characters,
at most 72 UTF-8 bytes, different from the current one) and its confirmation, with a
toggle to show the new password. It calls `POST /api/users/me/password` with
`currentPassword` and `newPassword`. On success the new token replaces the restricted one
and the user goes to the home of their role with a "Mot de passe modifié" notice. The
service errors `INVALID_CURRENT_PASSWORD`, `PASSWORD_UNCHANGED`, `VALIDATION_ERROR`,
`ACCOUNT_DISABLED` and `CONCURRENT_UPDATE` have their own French messages; a network failure
offers a retry. Passwords are never kept in the Redux state or in the browser storage.

### Login and account status (GLOP-145)

The login form distinguishes these responses from user-service:

| Response | Message |
|---|---|
| `401` | Adresse e-mail ou mot de passe incorrect |
| `403`, `ACCOUNT_PENDING`, request status `PENDING` | Votre demande est en cours de validation par l'association des commerçants. |
| `403`, `ACCOUNT_PENDING`, request status `REFUSED` | Votre demande a été refusée. Motif : followed by the exact `refusalReason` |
| `403`, `ACCOUNT_DISABLED` | Votre compte est désactivé. |
| `429` (gateway login rate limit) | Trop de tentatives de connexion. Veuillez réessayer dans une minute. |

Unknown responses and network failures display a generic connection error
instead of guessing an account status. Refusal reasons are rendered as text,
never as HTML. Missing refusal reasons are explicitly reported.

Errors use `role="alert"`, receive focus, and are connected to both fields with
`aria-describedby`. A `role="status"` live region announces loading; the submit
button keeps its label to avoid repeating the announcement. Login requests use
the shared API client injected into Redux thunks. Fields are
read-only and submission is disabled while a request is pending. The password is cleared
from the field as soon as the request is prepared and is never placed in React
or Redux state or browser storage; it is sent only in the login request body.

On success, merchants enter `/merchant` and association accounts enter `/admin`;
other accounts go to `/`. A previously requested route within the authorized role's
space is preserved. Route guards still enforce the role and the permissions.

Login component tests exercise the account responses (including non-JSON `403` errors), literal refusal text,
loading, retries, role destinations, password clearing, and axe audits.
They use the real JWT decoder with the existing test-token helper, including
invalid and expired login tokens. GLOP-143 tests also cover protected routes,
session expiration and keeping tokens out of browser storage and console logs.
Run `npm run lint`, `npm test`, and `npm run build` before submitting changes.

### Merchant requests screen (GLOP-146)

Association agents with the `VALIDATE_MERCHANTS` permission review merchant requests under
`/admin/merchant-requests` (the route guard keeps customers and merchants out).

| Route | Content |
|---|---|
| `/admin/merchant-requests` | List with a status filter (`PENDING` by default) and pagination (20 per page) |
| `/admin/merchant-requests/:id` | Request details with the « Accepter » and « Refuser » buttons (only for `PENDING` requests) |

API used (`user-service`, through the gateway):

| Action | Call |
|---|---|
| List | `GET /api/users/merchant-requests?status=PENDING&page=0&size=20`, answer: the Spring Page `{ content: [...], totalPages, totalElements, ... }` (the nested `page: { ... }` form is also accepted) |
| Details | `GET /api/users/merchant-requests/{id}` |
| Accept | `POST /api/users/merchant-requests/{id}/accept` |
| Refuse | `POST /api/users/merchant-requests/{id}/reject` with `{ "refusalReason": "..." }` (1 to 255 characters) |

Accepting asks for a confirmation. Refusing opens a native `<dialog>` (`showModal()`) with a required
reason limited to 255 characters and a character counter. The focus goes to the reason field, the
Escape key closes the dialog and the focus returns to the button that opened it. An empty reason is
reported with `role="alert"` and linked to the field with `aria-describedby`.

If another agent already handled the request (`409`), the list shows « Cette demande a déjà été traitée
par un autre agent » (`role="alert"`) and reloads itself. Loading and empty states use `role="status"`,
errors use `role="alert"`. A late answer to an older list request never replaces the current list.

jsdom does not implement `showModal()` and `close()`: `src/test/setup.js` adds a minimal version for the tests.

### Admin area (GLOP-156)

All the pages for association agents (and later the town hall) live under `/admin/**`, in a layout of
their own (`src/features/admin/AdminLayout.jsx`): a sidebar on the left, a top bar (account, « Se
déconnecter », button to fold the sidebar) and the content in `<main>`. Customers and merchants keep the
public layout. The old `/association/**` addresses redirect to `/admin/**`.

- **Guard:** `/admin/**` needs the `ASSOCIATION` role (`ProtectedRoute` in `App.jsx`). A customer or a
  merchant sees « Accès non autorisé » inside the public layout. The pages of the merchant requests also
  need the `VALIDATE_MERCHANTS` permission.
- **Lazy loading:** the admin code is a separate chunk (`AdminArea-*.js` and its CSS in the output of
  `npm run build`), loaded with `React.lazy` and `Suspense` only after the guard accepted the user.
  The chunk is also excluded from the service worker precache (`globIgnores` in `vite.config.js`), so a
  customer never downloads it. The Redux slice of the merchant requests stays in the main bundle: it
  contains API paths and messages, no screen.
- **Menu:** one list of data in `src/features/admin/menu.js` (`label`, `to`, optional `permission`).
  An entry is shown only when the JWT contains its permission. To add an entry, add a line to the list: the
  layout does not change. The real checks stay in the services.
- **Home:** number of pending requests (`GET /api/users/merchant-requests?status=PENDING&page=0&size=1`,
  field `page.totalElements`), shown only with `VALIDATE_MERCHANTS`.
- **Sidebar:** a button (`aria-expanded`, `aria-controls`) folds it; the state lives in memory only.
- **Accessibility:** skip link to the content, `nav` with an `aria-label`, `aria-current="page"` on the
  active entry (also shown by a bar and a bold text, not by the color alone), focus moved to the page title
  after each route change (except when the page is opened directly, so the skip link stays the first stop).
  The colors and fonts are the variables of the ShopLoc charter (`:root` in `OrderFlow.css`).
- **Town hall (later):** the layout and the menu already accept other roles and permissions. To open the
  area to the town hall, allow its role in the guard of `/admin/**` and add its entries (with their
  permissions) to `menu.js`.
- **Account name:** the JWT has no name claim, so the top bar shows the account type (« Association »).
  Showing a name needs a `name` claim in the token (user-service).

## Merchant articles (GLOP-150)

The merchant area links to `/merchant/articles`, guarded by the `MERCHANT` role.
It reads the connected store from `GET /api/stores/mine`, then lists the owner's
articles from `GET /api/stores/{storeId}/articles?page=0&size=20`. The list
includes unpublished articles and product stock quantities; services have no stock.
The page provides pagination, loading and error states, creation, editing and
unpublishing. Unpublishing sends an article update with `published: false` and
the current article version; it does not delete the article.

The store lookup depends on [store-service PR #37](https://github.com/shoploc-athena/store-service/pull/37)
(GLOP-137), which is merged. A local integration check covered article creation,
publication, withdrawal, stock updates and a stock version conflict. Keyboard
navigation and colour contrast still need browser verification.

[ArticleForm](src/features/articles/ArticleForm.jsx) accepts an optional `article`,
`onSubmit`, `onCancel`, `pending`, `error` and `nameError`. The page submits its
payload through the shared authenticated API client:

- Creation: `name`, `description`, `priceCents`, `type`, `published`, and
  `initialStock` for products only.
- Update: `name`, `description`, `priceCents`, `published`, and the article's
  `version`. Type is disabled, and no initial stock is sent.
- The parent supplies asynchronous errors and loading state. `nameError` is
  intended for `409 ARTICLE_NAME_ALREADY_USED` and is linked to the name field.
- When changing the article being edited, mount the form with `key={article.id}`
  so that unsaved fields from another article are not retained.

[Price helpers](src/features/articles/prices.js) use decimal strings and integer
arithmetic: `euroToCents("4,20")` returns `420`; `centsToEuro(420)` returns `"4,20"`
for form fields. `formatPriceCents` uses French `Intl.NumberFormat` for currency
display. More than two decimal places, negative values and amounts beyond
JavaScript's exact integer range are rejected rather than rounded.

For a product, opening the stock editor first reads
`GET /api/stores/{storeId}/articles/{articleId}/stock`. Updating the available
quantity sends `PUT` to the same URL with `availableQuantity` and the stock
response's `version`, not the article version. A `STALE_STOCK_VERSION` conflict
requires reloading the stock before retrying. Name and article-version conflicts
are also reported explicitly.

Run the focused tests with:

```bash
npm test -- src/features/articles/prices.test.js src/features/articles/ArticleForm.test.jsx src/features/articles/MerchantArticles.test.jsx
```

Then run the normal lint, full test suite and build. Component tests include
axe audits of the form, validation errors and connected page. These mocked
tests do not replace a real integration test after GLOP-137 is deployed.

## Merchant registration (GLOP-144)

The public `/register/merchant` page calls `POST /api/users/merchants`
anonymously with `firstName`, `lastName`, `email`, `password`, `storeName` and
`storeAddress`. A `201` shows the pending-approval confirmation without logging
in or changing the current session.

The form checks required fields and the server's length limits: 100 characters
for names, 255 for email and store address, and 150 for store name. Email format
is checked by the browser; the server remains authoritative. Passwords must have
12 to 72 characters and at most 72 UTF-8 bytes, including when using accents or
supplementary characters.

Passwords are never put in React/Redux state or browser storage. The password
field is cleared and masked as soon as a valid request is sent. On failure,
other fields remain filled, but the password must be entered again before
retrying. The form explains this behavior.

A `409` marks the email field as already used. A `400` maps the backend's
`errors: [{ field, message }]` to the corresponding fields using French
constraint descriptions rather than displaying the server's English messages.
Unknown validation fields still produce an explicit general error. Network,
service and invalid-response errors are announced without showing confirmation.
There is no automatic retry of this account-creation request.

The form has a focused error summary, linked field errors, loading announcements,
a password visibility toggle and disabled controls while sending. Component
tests cover the public route, payload, confirmation without authentication,
validation boundaries (including UTF-8), double submission, errors, retry and
axe audits. Manual keyboard and browser contrast checks remain necessary.

For local registration, the gateway/Vite API target must also route
`/api/users/merchants` to user-service.

## Project status

| Item | Status |
|---|---|
| Project skeleton (Vite, React, Redux Toolkit) | Done |
| Product list page | Done |
| Offline support (Workbox) | Done |
| Unit tests | Done |
| Docker image and gateway | Done |
| CI pipeline | Done |
| Docker image published to GHCR | Done |
| Merchant, association and account screens (login, password change, store, articles, opening hours) | Done, except article image deletion, listing and preview |
| End-to-end tests | In `shoploc-infra` (Playwright), not in this repository |

## Team

Master MIAGE, Université de Lille.

- Marie
- Lan
- Brunine
- Angela