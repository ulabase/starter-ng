---
type: Architecture
title: Application Runtime and SSR
description: How the ulabase-starter-ng app boots, how hybrid SSR render modes are declared, and how the Express 5 server, hydration, setup screen, welcome page, and authenticated shell fit together.
tags: [architecture, runtime, ssr, bootstrap, hydration, express, angular]
verified:
  - by: openwiki/0.9.0
    at: 2026-11-29T16:19:11.792Z
sources:
  - id: openwiki-source-73378d4ee3f791429188ddb5
    resource: repo://angular.json
  - id: openwiki-source-53b198bca9fa0abbe11c24a6
    resource: repo://src/app/app.config.server.ts
  - id: openwiki-source-1b6b17b8afa47babcf26380f
    resource: repo://src/app/app.config.ts
  - id: openwiki-source-d3086358408fd7acf5360013
    resource: repo://src/app/app.html
  - id: openwiki-source-4dcb96c57cd6fc12d9eb28a5
    resource: repo://src/app/app.routes.server.ts
  - id: openwiki-source-407c70ba325b6f9e6aa4707e
    resource: repo://src/app/app.routes.ts
  - id: openwiki-source-533e7761316e2fac327194b8
    resource: repo://src/app/app.ts
  - id: openwiki-source-04a212cd84ffc1653fb72e76
    resource: repo://src/app/just-signed-up.ts
  - id: openwiki-source-0980df84d522a6755217a044
    resource: repo://src/app/pages/shell/shell.html
  - id: openwiki-source-9fd5be7b4a86f1a62c53cab3
    resource: repo://src/app/pages/shell/shell.ts
  - id: openwiki-source-28b8c96a52d3e0907fdec77c
    resource: repo://src/app/pages/welcome/welcome.ts
  - id: openwiki-source-f799c5ed3f26adca6b411253
    resource: repo://src/main.server.ts
  - id: openwiki-source-d4189bbeecb62806cb297b5a
    resource: repo://src/main.ts
  - id: openwiki-source-d9b845a7425932c3767a237e
    resource: repo://src/server.ts
generated: { by: "openwiki/0.9.0", at: "2026-11-29T16:19:11.792Z" }
---

# Application Runtime and SSR

This page covers how the application runs: the dependency layers behind the runtime, the client and server bootstrap chains, hybrid SSR render modes (including the server-rendered welcome page and the client-rendered authenticated shell), the Express 5 Node server, hydration, the connect-your-service screen, and the authenticated shell chrome.

For route maps and guards see [Routing and Guards](routing-and-guards.md). For session and token semantics see [Auth Session](auth-session.md). For the 451 consents overlay see [Consents Gate](../concepts/consents-gate.md). Deployment commands live in the [Runbook](../operations/runbook.md).

## Dependency layers

The runtime sits on three layers. Templates and CSS are the disposable skin; Angular components hold framework glue (signals, forms, `RhAuthService` injection); `@ulabase/kit` plus its Angular adapter `@ulabase/kit-ng` own bearer-token persistence and session logic. Do not reimplement auth or token handling in app code — depend on the kit.

`@ulabase/kit-ng` bridges kit and Angular with the primitives this app calls: `RhAuthService` (reactive session signals), `authGuard` / `publicGuard`, `provideRhAuth`, `isValidApiBaseUrl`, `setToken` / `scheduleRefresh` / `getToken`.

## Bootstrap chain

Browser entry is [`src/main.ts`](../../src/main.ts), which calls `bootstrapApplication(App, appConfig)`. `appConfig` in [`src/app/app.config.ts`](../../src/app/app.config.ts) is the single place that wires the runtime:

1. `isValidApiBaseUrl(environment.apiUrl)` decides whether routes exist at all (see [Connect your service](#connect-your-service)).
2. `provideRouter(activeRoutes)` registers those routes (or none).
3. `provideClientHydration(withEventReplay(), withNoIncrementalHydration())` enables hydration with event replay and disables incremental hydration.
4. `provideRhAuth({ apiBaseUrl: environment.apiUrl, onError: consentsOnError })` configures kit-ng — including the `onError` hook that raises the consents gate on HTTP 451.
5. `{ provide: TitleStrategy, useClass: AppTitleStrategy }` installs the document-title strategy used by the shell.

The root template [`src/app/app.html`](../../src/app/app.html) always renders `<app-consents-gate />` above the router outlet (or the setup screen), so the 451 consents overlay can cover the entire app.

The server entry is [`src/main.server.ts`](../../src/main.server.ts). It exports a default `bootstrap` that calls `bootstrapApplication(App, config, context)` with a `BootstrapContext`. The server `config` in [`src/app/app.config.server.ts`](../../src/app/app.config.server.ts) is `mergeApplicationConfig(appConfig, serverConfig)`, where `serverConfig` adds `provideServerRendering(withRoutes(serverRoutes))`. Client and server therefore share `appConfig` (including `provideRhAuth`) and only differ by the server-rendering provider.

```mermaid
sequenceDiagram
    participant Main as main.ts
    participant Cfg as appConfig
    participant Kit as provideRhAuth
    participant Root as App
    participant Setup as Setup screen
    participant Frag as consumeFragmentToken

    Main->>Cfg: bootstrapApplication(App, appConfig)
    Cfg->>Kit: provideRhAuth with apiBaseUrl and onError
    Main->>Root: construct App
    Root->>Root: evaluate apiConfigured
    alt apiUrl invalid
        Root->>Setup: show Connect your service
    else apiUrl valid and browser
        Root->>Frag: consumeFragmentToken
        Frag->>Kit: setToken and scheduleRefresh
    end
```

Browser bootstrap: appConfig wires router, hydration, and RhAuth; App then either shows the setup screen or consumes the URL fragment token.

Bootstrap always installs `provideRhAuth`; route registration and the fragment-token read are conditional on a valid `apiUrl` and the browser platform.

## Hybrid SSR render modes

Angular hybrid SSR is declared in [`src/app/app.routes.server.ts`](../../src/app/app.routes.server.ts). Every `ServerRoute` there must mirror a real client route in [`src/app/app.routes.ts`](../../src/app/app.routes.ts), or SSR route extraction fails. Feature-flag conditionals on the server routes mirror the same flags on the client routes.

Render modes exactly as declared:

| Path | `RenderMode` | Gated by | Why |
|---|---|---|---|
| `auth/login` | `Prerender` | always | Static public page |
| `auth/signup` | `Prerender` | `emailRegistration \|\| oauthLogin` | Static public page |
| `auth/verify` | `Client` | `emailRegistration` | Calls `verify()` via API, then shows the result |
| `auth/forgot-password` | `Prerender` | `passwordReset` | Static public page |
| `auth/reset-password` | `Prerender` | `passwordReset` | Static public page |
| `auth/activate` | `Client` | `teamInvitations` | Reads the invitation and the current session on init |
| `invitations/accept` | `Client` | `teamInvitations` | Same page, second path |
| `''` (welcome page) | `Server` | always | Public first page, rendered on the server at each request |
| `**` | `Client` | always | Catch-all: the authenticated shell and its children need the browser-held token |

The **welcome page** is the first `path: ''` route (`pathMatch: 'full'`) in `app.routes.ts`, loading the `Welcome` component. It is `RenderMode.Server` so it arrives as HTML on first load. In the browser, a signed-in user (detected via `getToken()`) is transparently redirected to `/home`.

The **signed-in shell** is the second `path: ''` route, guarded by `authGuard`, with children `home`, `teams`, `teams/new`, `teams/:id`, and `account`. These, and any other authenticated path, fall under the `**` catch-all in `app.routes.server.ts` and are therefore `RenderMode.Client`.

**Key constraint:** the bearer token lives in browser `localStorage` (fed via `setToken` and persisted by `@ulabase/kit-ng`), not in a cookie the server receives. Authenticated routes therefore cannot be server-rendered — the shell and its children are `RenderMode.Client` via the `**` catch-all. The public welcome page has no such constraint and is `RenderMode.Server`. Public auth pages are `Prerender` where possible; `auth/verify` and the invitation paths need live API calls and are `Client`.

## Express 5 server and SSR request path

The build is hybrid server output (`angular.json`: `"outputMode": "server"`, browser entry `src/main.ts`, server entry `src/main.server.ts`, SSR entry `src/server.ts`). The SSR entry [`src/server.ts`](../../src/server.ts) is an Express 5 app:

1. `new AngularNodeAppEngine({ trustProxyHeaders: ['x-forwarded-host', 'x-forwarded-proto'] })` creates the SSR engine with trusted proxy headers for host and protocol.
2. `express.static(browserDistFolder)` serves built browser assets from `../browser` with `maxAge: '1y'`, `index: false`, `redirect: false`.
3. A catch-all middleware calls `angularApp.handle(req)` on the engine. A returned response is written with `writeResponseToNodeResponse`; `null` falls through to `next()`.
4. The listener starts when the module is the main entry (`isMainModule`) or under PM2 (`process.env['pm_id']`), on `PORT` or default `4000`.
5. `export const reqHandler = createNodeRequestHandler(app)` exposes the same app to the Angular CLI dev-server, the build, or Firebase Cloud Functions.

The production run command is `node dist/ulabase-starter-ng/server/server.mjs` (npm script `serve:ssr:ulabase-starter-ng`) — see the [Runbook](../operations/runbook.md).

```mermaid
sequenceDiagram
    participant Browser
    participant Express as Express 5
    participant Static as express.static
    participant Engine as AngularNodeAppEngine

    Browser->>Express: HTTP request
    Express->>Static: try asset in browser folder
    alt static file matched
        Static-->>Browser: cached asset
    else no static match
        Express->>Engine: angularApp.handle(req)
        alt route is RenderMode.Server
            Engine-->>Browser: server-rendered HTML per request
        else route is RenderMode.Prerender
            Engine-->>Browser: prerendered HTML from build output
        else route is RenderMode.Client
            Engine-->>Browser: app shell HTML for client render
        end
    end
```

HTTP request flow: static assets short-circuit before Angular runs; remaining requests are dispatched by the engine according to each route's render mode.

## Hydration

`appConfig` calls `provideClientHydration(withEventReplay(), withNoIncrementalHydration())`. Prerendered and server-rendered pages hydrate on the client without a full re-render, and event replay covers interactions that happen before hydration finishes. Incremental hydration is explicitly disabled. Client-rendered routes (shell children, verify, invitations) do not rely on server HTML matching — they simply mount in the browser.

Browser-only APIs must stay behind platform checks. `App` guards `consumeFragmentToken` with `isPlatformBrowser`, and `ThemeService` only touches `localStorage` / `document` on the client.

## Connect your service

When `environment.apiUrl` is missing or not a valid Ulabase base URL (`isValidApiBaseUrl` is false):

- `appConfig` passes an empty route array to `provideRouter`, so the router never runs initial navigation or guards against a bad backend.
- [`src/app/app.html`](../../src/app/app.html) renders the "Connect your service" setup screen instead of `<router-outlet />`.
- `App` logs an error naming the bad `apiUrl` and which environment file to fix (`environment.dev.ts` for `ng serve`, `environment.ts` for production builds).

This is an invariant: invalid `apiUrl` ⇒ no routes ⇒ setup screen. The screen instructs the user to create a service, run `npx ulabase login` and `npx ulabase setup --srv <service id>`, then reload.

## Fragment token intake

On browser load with a valid `apiUrl`, `App` runs `consumeFragmentToken()` ([`src/app/app.ts`](../../src/app/app.ts)):

- It parses `#access_token=...` from the URL hash (the redirect target after email verification or OAuth), calls `setToken`, and `scheduleRefresh({ apiBaseUrl })`.
- It reads the one-shot `?flow=signup` query marker into the `justSignedUp` signal (welcome banner in the shell).
- It clears both the fragment and the `flow` marker via `history.replaceState` so they do not linger in browser history.

## Authenticated shell

Once `authGuard` admits a user, [`src/app/pages/shell/shell.ts`](../../src/app/pages/shell/shell.ts) owns the chrome around the inner router outlet:

- **Title strategy** — `AppTitleStrategy` (registered in `appConfig`) appends ` · Ulabase Starter` to the route title from `app.routes.ts`, or sets the bare suffix when a route has no title.
- **Progress bar** — a `navigating` signal is set on `NavigationStart` and cleared on `NavigationEnd` / `NavigationCancel` / `NavigationError`. While true, `shell.html` shows the top `nav-progress` bar, so lazy-loaded route chunks do not look like a frozen app.
- **Session chrome** — user initials, display name, active team name, theme toggle, and logout all read `RhAuthService` signals. The one-shot welcome banner consumes `justSignedUp` and then resets it.

The shell's children are `home`, `teams`, `teams/new`, `teams/:id`, and `account`, all lazy-loaded. The shell is only ever client-rendered (via the `**` catch-all in `app.routes.server.ts`), which is what lets it assume a browser-held token and inject `ThemeService` safely.

## Related pages

- [Auth Session](auth-session.md) — `RhAuthService` signals, `checkSession`, token lifecycle
- [Routing and Guards](routing-and-guards.md) — route map, `authGuard` / `publicGuard`, title suffix
- [Consents Gate](../concepts/consents-gate.md) — 451 overlay and `consentsOnError`
- [Runbook](../operations/runbook.md) — build, SSR serve, `PORT`, environment configuration
- [Source Map](../source-map.md) — file inventory for the entries above
