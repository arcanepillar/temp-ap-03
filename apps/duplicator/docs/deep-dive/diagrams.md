# Diagrams

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-04-19`
- Canonical sources: `app/**`, `context/**`, `hooks/**`, `lib/**`, `prisma/schema.prisma`

## System Context

```mermaid
flowchart LR
    Browser[Browser in BC admin iframe] --> Proxy[the Hono HTML gate]
    Proxy --> App[Feature routes / app pages]
    App --> Session[SessionProvider]
    App --> Shell[AppShellProvider]
    App --> SWR[SWR hooks]
    SWR --> API[src/server/*-routes.ts]
    API --> Auth[getSession()]
    API --> Dup[duplication services]
    API --> Bill[billing services]
    API --> DB[(Postgres via Prisma)]
    Dup --> BCContent[BigCommerce content APIs]
    Bill --> BCBilling[Unified Billing GraphQL]
```

## Install And Load Sequence

```mermaid
sequenceDiagram
    participant BC as BigCommerce
    participant Auth as /api/auth
    participant Load as /api/load
    participant A as lib/auth.ts
    participant DB as lib/db.ts
    participant B as Browser

    BC->>Auth: install callback query params
    Auth->>A: getBCAuth()
    A->>DB: setUser()/setStore()/setStoreUser()
    Auth->>B: set bc_app_session + redirect with context

    BC->>Load: signed_payload_jwt
    Load->>A: getBCVerify()
    A->>DB: setSession()
    Load->>DB: getOrCreatePlan()
    Load->>B: set bc_app_session + redirect to app URL
```

## Duplicate Request Sequence

```mermaid
sequenceDiagram
    participant UI as Feature UI
    participant API as /api/bc/duplicate
    participant Auth as getSession()
    participant DB as lib/db.ts
    participant Dup as duplication services
    participant BC as BigCommerce content API

    UI->>API: DuplicateRequest
    API->>Auth: verify app session
    API->>DB: load Plan
    API->>BC: fetch source snapshot
    API->>Dup: normalize + filter global regions
    alt merge needed
        API->>BC: fetch destination snapshot
        API->>Dup: mergeRegions() / smartMergeRegions()
    end
    alt existing destination
        API->>BC: fetch destination snapshot
        API->>DB: createRestorePoint()
    end
    API->>BC: publish final regions
    opt copySeo
        API->>BC: read source SEO + patch destination SEO
    end
    API->>DB: logDuplication()
    API->>DB: update Plan usage / channel lock
    API-->>UI: success
```

## Billing State Machine

```mermaid
stateDiagram-v2
    [*] --> NoChange
    NoChange --> PendingCheckout: checkout route
    NoChange --> PendingEffectiveDate: schedule-change route
    NoChange --> PendingEffectiveDate: cancel route (period-end)
    PendingCheckout --> Completed: return route or matching webhook
    PendingCheckout --> Abandoned: clear-pending-checkout / failed return
    PendingCheckout --> Failed: checkout creation failure
    PendingEffectiveDate --> PendingCheckout: apply-scheduled-change
    PendingEffectiveDate --> Abandoned: cancel-scheduled-change
    PendingEffectiveDate --> Completed: cancellation webhook / collapse to free
```

## Persistence Relationships

```mermaid
erDiagram
    Store ||--o| Plan : has
    Store ||--o{ BillingChange : has
    Store ||--o{ DuplicationLog : has
    Store ||--o{ RestorePoint : has
    User }o--o{ Store : via_StoreUser
```

## State Ownership

```mermaid
flowchart TD
    URL[URL context + route] --> SessionProvider
    SessionProvider --> HeaderNav[Header / Nav links]

    DBPlan[(Plan)] --> usePlan
    usePlan --> AppShellProvider
    AppShellProvider --> HeaderNav
    AppShellProvider --> FeaturePages

    BCSnapshot[BC page snapshot] --> usePageSnapshot
    usePageSnapshot --> EditorDraft[local draft state]
    EditorDraft --> FinalRegions[finalRegions]
    FinalRegions --> DuplicateRoute[/api/bc/duplicate]

    BillingDB[(Plan + BillingChange)] --> useBillingStatus
    useBillingStatus --> useBillingState
    useBillingState --> BillingUI[Billing page + drawer]
```
