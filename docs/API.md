# API Reference

**Base URL:** `http://<host>:<port>`  
**Auth header:** `X-API-Key: <plaintext-key>` on all `/api/v1/*` endpoints.  
**Content-Type:** `application/json` for all request bodies.

All JSON responses follow the envelope:
```json
{ "success": true, "data": { ... } }
{ "success": false, "error": { "code": "ERROR_CODE", "message": "..." } }
```

---

## GET /health

No auth. Returns `200` when the server is up.

```json
{ "status": "ok" }
```

---

## GET /auth/qr

No auth. Returns an HTML page with the QR code for linking your WhatsApp number. Auto-refreshes every 4 seconds. Open in a browser.

---

## POST /api/v1/auth/qr

Get the current QR code as JSON (for programmatic linking).

**Response `200`**
```json
{
  "success": true,
  "data": { "qr": "<qr-string>", "expiresAt": 1751500000000, "state": "qr_pending" }
}
```

**Errors:** `409` if already connected.

---

## GET /api/v1/status

**Response `200`**
```json
{
  "success": true,
  "data": {
    "state": "connected",
    "linkedNumber": "628123456789",
    "outbox": { "pending": 0, "dead": 2 }
  }
}
```

`state` is one of: `disconnected` `connecting` `qr_pending` `connected` `logged_out`

---

## POST /api/v1/messages/send-text

**Request**
```json
{ "to": "628123456789", "text": "Hello from the gateway!" }
```

- `to` — E.164 digits only, no `+` or spaces, 7–15 digits.
- `text` — 1–4096 characters.

**Response `202`**
```json
{ "success": true, "data": { "messageId": "ABCDEF123...", "timestamp": 1751500000000 } }
```

**Errors:** `409` not connected · `422` validation failed.

---

## POST /api/v1/messages/send-media

**Request — remote URL**
```json
{
  "to": "628123456789",
  "media": { "url": "https://example.com/photo.jpg" },
  "mimeType": "image/jpeg",
  "caption": "Optional caption"
}
```

**Request — Base64**
```json
{
  "to": "628123456789",
  "media": { "base64": "<base64-encoded-file>" },
  "mimeType": "image/png",
  "fileName": "screenshot.png"
}
```

Allowed `mimeType` values: `image/jpeg` `image/png` `image/webp` `video/mp4` `audio/mpeg` `audio/ogg` `application/pdf`

**Response `202`** — same as send-text.

**Errors:** `409` not connected · `413` file > 16 MB · `422` validation failed.

---

## POST /api/v1/webhooks/config

Configure the endpoint that receives incoming messages and delivery status updates.

**Request**
```json
{
  "targetUrl": "https://your-server.com/webhook",
  "secret": "at-least-16-chars-random-string",
  "subscribedEvents": ["message.inbound", "message.status"],
  "isActive": true
}
```

- `targetUrl` — HTTPS required.
- `secret` — 16–128 chars; used to sign payloads with HMAC-SHA256.
- `subscribedEvents` — one or both of `message.inbound`, `message.status`.

**Response `200`**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "targetUrl": "https://your-server.com/webhook",
    "subscribedEvents": ["message.inbound"],
    "isActive": true
  }
}
```

Note: `secret` is write-only and never returned in responses.
