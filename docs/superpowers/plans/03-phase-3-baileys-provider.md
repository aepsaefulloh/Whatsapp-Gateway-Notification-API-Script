# 03 — Phase 3: Core Baileys Provider

**Depends on:** Phase 2 (`IWhatsAppProvider`, `ISessionRepository`, event bus). **Enables:** Phase 5. **Parallelizable with:** Phase 4.

**Objective:** Implement the only V1 concrete engine — `BaileysProvider` — backed by SQLite auth state, emitting normalized events onto the event bus. **No browser.** The engine is confined to `src/providers/baileys/`; nothing else in the app imports Baileys.

## Files

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `src/providers/baileys/baileys.provider.ts` | `implements IWhatsAppProvider`; owns the socket lifecycle, QR, send, reconnect |
| Create | `src/providers/baileys/auth-state.ts` | adapts `ISessionRepository` into the auth-state shape Baileys expects |
| Create | `src/providers/baileys/event-mapper.ts` | pure fns: Baileys events → `NormalizedWaEvent` |
| Test | `tests/unit/event-mapper.test.ts` | deterministic mapping, no live connection |

## Design notes
- **Auth state:** `auth-state.ts` wraps `session.repository` so Baileys reads/writes creds + signal keys through SQLite. This replaces the demo `useMultiFileAuthState` — atomic, restart-safe, no loose files.
- **Connection lifecycle:** `connect()` is idempotent; on unexpected `close` (not `loggedOut`) it reconnects with exponential backoff; on `loggedOut` it calls `session.clear()` and moves to `logged_out`.
- **QR:** `requestQr()` resolves with the raw QR string + expiry when the socket emits a QR while unlinked; throws `NotConnectedError`-style conflict if already `connected`.
- **Events:** the provider subscribes to Baileys `messages.upsert` and message-status updates, maps them via `event-mapper`, and pushes to the bus through `onEvent`. Connection changes also emit `connection.update`.
- **Media send:** accepts `Buffer` (from Base64) or `{ url }` (remote) — matches the API contract. The provider does not fetch/validate size; that guard lives in the service layer (Phase 5).

## Send behavior
- `sendText(toJid, text)` → returns `{ messageId, timestamp }`.
- `sendMedia(payload)` → picks the Baileys message type from `mimeType` (image/video/audio/document), attaches caption/filename, returns `SendResult`.
- Both throw a typed error if `getConnectionState() !== 'connected'` (mapped to `409 NOT_CONNECTED` upstream).

## Tasks
- [ ] **3.1** Write `event-mapper.ts` (pure). **Test first:** a sample Baileys inbound object maps to `{ type:'message.inbound', data:{...} }` with expected fields; a status object maps to `message.status`; unknown shapes are ignored/typed-safe. Commit.
- [ ] **3.2** Write `auth-state.ts` bridging `ISessionRepository`. Commit.
- [ ] **3.3** Write `baileys.provider.ts`: `connect`, `requestQr`, `getConnectionState`, `disconnect`, `onEvent`. Commit.
- [ ] **3.4** Add `sendText` + `sendMedia` with the not-connected guard. Commit.
- [ ] **3.5** Manual smoke (documented, not automated): boot provider, scan QR, confirm `connected`, restart process, confirm session restored from DB without re-scan. Record result in the PR. Commit any fixes.

## Exit Criteria
`event-mapper` unit tests green; provider connects and persists/restores session across restart via SQLite (manual smoke passes); no module outside `src/providers/baileys/` imports Baileys; `typecheck`/`lint`/`test` green.
