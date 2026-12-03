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
- A running `store-service` for the API-connected catalogue only; not required for the GLOP-95 prototype

### Run locally

```bash
git clone https://github.com/shoploc-athena/shoploc-frontend.git
cd shoploc-frontend
npm install
npm run dev
```

The application is available at `http://localhost:5173`. In development, requests to `/api` are forwarded to `http://localhost:8080` (see `vite.config.js`).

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

The application calls the API with relative URLs (`/api/...`), so it needs no configuration. In production, the gateway (nginx) forwards `/api` to the back-end services. In development, the Vite proxy does the same.

Never commit secrets. Local environment files (`.env`, `.env.*`) are ignored by Git.

## Project structure

```text
shoploc-frontend
├── .github/                  # CI workflows, PR template, Dependabot
├── public/                   # Static files
├── src/
│   ├── app/                  # Redux store
│   ├── features/             # One folder per feature (slice, components, tests)
│   │   ├── products/
│   │   └── stores/
│   ├── test/                 # Shared Vitest setup and axe audit helper
│   ├── App.jsx
│   └── main.jsx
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
| `/merchant/*` | `MERCHANT` |
| `/association/*` | `ASSOCIATION` with `VALIDATE_MERCHANTS` |

The merchant and association landing pages are integration points for their
respective journeys; they do not implement business operations.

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

### Merchant registration (GLOP-144)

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
| End-to-end tests | Planned |

## Team

Master MIAGE, Université de Lille.

- Marie
- Lan
- Brunine
- Angela