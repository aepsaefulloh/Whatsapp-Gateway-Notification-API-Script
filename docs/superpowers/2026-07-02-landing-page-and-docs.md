# Landing Page & Item Description — Self-Hosted WhatsApp Gateway & Notification API

> **Status:** Draft konten untuk listing CodeCanyon
> **Placeholder nama produk:** `[Nama Produk Anda]` — ganti di semua tempat sebelum publish
> **Sumber kebenaran teknis:** `docs/superpowers/specs/2026-07-02-whatsapp-gateway-design.md` + `docs/superpowers/plans/`
> **Catatan penamaan endpoint:** lihat bagian "Catatan Konsistensi" di akhir dokumen sebelum publish.
> **UI/UX direction:** hasil pass `ui-ux-pro-max` - developer-tool landing, trust-first, dark code surface, CTA hijau, social proof sebelum CTA ulang.

---

## 1. HERO SECTION

### Headline
**Notifikasi WhatsApp Tanpa Drama Server. Tanpa Chrome. Tanpa Redis. Tanpa RAM Jebol.**

### Sub-headline
`[Nama Produk Anda]` adalah WhatsApp Gateway self-hosted berbasis **Baileys** — bukan Puppeteer, bukan whatsapp-web.js. Satu API sederhana untuk kirim pesan teks & media, dengan sistem **webhook outbox** yang menjamin setiap notifikasi sampai ke server Anda, bahkan saat server Anda sempat down. Jalankan di VPS termurah sekalipun.

### Badge Fitur
`[No Chrome/Puppeteer]` &nbsp;·&nbsp; `[Docker Ready]` &nbsp;·&nbsp; `[SQLite — No Redis Required]` &nbsp;·&nbsp; `[Webhook-First Architecture]`

### Primary CTA
**Coba via Docker dalam 5 menit**  
Secondary CTA: **Lihat Dokumentasi API**

### Hero Visual Direction
Gunakan visual "terminal + webhook delivery timeline" di atas background gelap bernuansa slate/navy. CTA utama memakai hijau endpoint (`#22C55E`) agar terasa seperti status sukses/API ready. Hindari ikon emoji sebagai elemen UI; gunakan ikon SVG konsisten (mis. Lucide/Heroicons/Phosphor) untuk Chrome-free, Docker, SQLite, dan webhook reliability.

### Trust Signals Above the Fold
- **No Chromium runtime** - lebih ringan untuk VPS kecil.
- **At-least-once webhook delivery** - event masuk database sebelum dikirim.
- **Single-container deploy** - tidak butuh Redis/Postgres untuk V1.
- **Reviewer-friendly QR page** - scan nomor lewat browser di `/auth/qr`.

---

## 2. PAIN POINTS vs SOLUSI

Kebanyakan script WhatsApp gateway di luar sana dibangun di atas **Puppeteer** — yang berarti mereka diam-diam menjalankan browser Chrome penuh di background. Ini yang biasanya terjadi:

| Masalah Umum (Script Berbasis Chrome/Puppeteer) | Solusi `[Nama Produk Anda]` |
|---|---|
| RAM membengkak **1GB+** per instance karena menjalankan Chromium penuh | Berbasis **Baileys** — bicara langsung ke protokol WhatsApp Web, RAM efektif **~50–100MB** |
| Chrome/Puppeteer sering **crash** tanpa alasan jelas, apalagi di VPS 1 vCPU | Tidak ada browser untuk di-crash — proses lebih ringan dan lebih stabil |
| Server restart / down sebentar → **notifikasi hilang permanen** | **Outbox Pattern** berbasis SQLite: setiap event tersimpan dulu sebelum dikirim, tidak ada yang hilang |
| Instalasi ribet: butuh dependency sistem, library Chromium, konfigurasi headless yang rewel | **1-click deploy** via `docker-compose up -d` |
| Sering butuh Redis/queue eksternal hanya untuk reliability dasar | Cukup **SQLite (WAL mode)** — tanpa service tambahan untuk dikelola |

---

## 2.1 RECOMMENDED LANDING STRUCTURE

Struktur halaman yang disarankan dari pass `ui-ux-pro-max`:

1. **Hero + CTA** - value proposition singkat, badge teknis, CTA Docker, CTA API docs.
2. **Problem vs Solution** - kontras Puppeteer/Chrome vs Baileys/SQLite.
3. **Reliability Story** - jelaskan outbox lifecycle dengan diagram `pending -> processing -> sent/dead`.
4. **Feature Cards** - API, media, QR portal, webhook signing, rate limit, Docker deploy.
5. **Proof / Trust Block** - testimoni beta, screenshot QR page, cuplikan Postman collection, atau badge "No browser dependency".
6. **Interactive API Docs** - endpoint utama + cURL singkat.
7. **Installation CTA** - `docker compose up -d --build`, lalu buka `/auth/qr`.
8. **FAQ + Legal Disclaimer** - unofficial Baileys, bukan WhatsApp Business API resmi, risiko ban jika spam.

Catatan implementasi visual:
- Gunakan font heading **Space Grotesk** dan body **DM Sans** untuk rasa developer-tool modern.
- Pakai palet `#020617` background, `#F8FAFC` text, `#22C55E` CTA/status, `#334155` border.
- Jaga kontras teks minimal WCAG 4.5:1, fokus keyboard terlihat, dan `prefers-reduced-motion` dihormati.
- Hindari halaman terlalu text-heavy: pecah blok panjang menjadi kartu, tabel, timeline, dan code block.

---

## 3. CORE FEATURES WORKFLOW

### Developer-First RESTful API
Tidak ada dashboard yang harus Anda klak-klik. Semua interaksi lewat REST API sederhana — kirim pesan, cek status, atur webhook, semuanya lewat HTTP request yang bisa langsung Anda panggil dari sistem CRM, e-commerce, atau internal tool Anda.

### Bulletproof Outbox Pattern
Ini jantung dari produk ini. Setiap kali ada event — pesan masuk atau perubahan status pengiriman — event tersebut **ditulis dulu ke database** sebelum dicoba dikirim ke webhook URL Anda (lihat konfigurasi di bagian 6). Kalau server Anda sedang down atau webhook gagal merespons, sistem tidak langsung membuang event tersebut. Sebaliknya:

- Event mengikuti status lifecycle: **`pending` → `processing` → `sent`** (atau **`dead`** jika gagal total).
- Setiap kegagalan pengiriman memicu **retry otomatis, maksimal 5 kali**, dengan jeda yang semakin panjang di setiap percobaan (exponential backoff) — supaya tidak membanjiri server Anda saat baru pulih dari downtime.
- Kalau setelah 5 kali percobaan tetap gagal, event ditandai `dead` dan tercatat rapi — Anda bisa cek jumlahnya lewat endpoint status, tanpa harus menggali log mentah.
- Karena event sudah tersimpan **sebelum** percobaan pengiriman pertama, restart server sekalipun tidak akan menghilangkan notifikasi yang sedang antre.

Hasilnya: Anda bisa deploy di server buyer yang sesekali down untuk maintenance, tanpa takut kehilangan notifikasi transaksi penting.

### Flexible Media Handshake
Kirim gambar, video, atau dokumen dengan dua cara — mana pun yang lebih cocok dengan arsitektur sistem Anda:
- **Remote URL** — cukup kirim link, gateway yang mengambil dan mengirimkannya.
- **Base64 String** — encode file langsung di request body, cocok untuk sistem yang tidak punya storage publik.

### Minimalist QR Portal
Autentikasi nomor WhatsApp semudah membuka satu halaman browser: buka `GET /auth/qr`, scan, selesai. Tidak perlu Postman, tidak perlu curl, tidak perlu baca dokumentasi teknis dulu — bahkan reviewer Envato bisa memverifikasi produk ini dalam hitungan detik.

### Secure API Gateway
Keamanan bukan tempelan belakangan:
- **Validasi input via Zod Schema** — setiap request divalidasi ketat sebelum diproses.
- **API Key Hashing** — kunci API tidak pernah disimpan dalam bentuk plaintext.
- **Multi-layer rate limiting** — melindungi endpoint kirim pesan dari spam maupun brute-force, sekaligus melindungi nomor WhatsApp Anda dari risiko pemblokiran akibat pengiriman berlebihan.

---

## 4. TECHNICAL SPECIFICATION

| Komponen | Teknologi | Kenapa Ini Pilihan Tepat |
|---|---|---|
| Engine WhatsApp | **Baileys** | Tanpa headless browser — footprint memori kecil, cocok untuk VPS ekonomis |
| Web Framework | **Fastify** | Overhead lebih rendah dari Express, throughput routing lebih tinggi — penting saat volume notifikasi naik |
| Bahasa | **TypeScript** (strict mode) | Kontrak tipe yang jelas, lebih sedikit bug runtime, kode lebih mudah diaudit |
| Database & Session | **SQLite (WAL mode)** | Satu file database, atomic write, tidak butuh service eksternal — titik seimbang antara file-based tradisional dan kompleksitas Redis |
| Validasi | **Zod** | Satu skema jadi sumber kebenaran untuk validasi request sekaligus tipe TypeScript |
| Deployment | **Docker & Docker Compose** | Environment konsisten di server mana pun, deploy dalam satu perintah |

**Kenapa kombinasi ini optimal untuk VPS kecil:** setiap komponen dipilih karena tidak menambah proses/service terpisah yang harus dikelola buyer. Tidak ada Chromium yang perlu di-maintain, tidak ada Redis yang perlu di-provision terpisah — satu container, satu file database, jalan.

---

## 5. SYSTEM REQUIREMENTS

**Runtime**
- Node.js **v20 LTS** atau lebih baru (jika deploy tanpa Docker)
- Docker Engine **20.10+** & Docker Compose **v2** (metode deploy yang direkomendasikan)

**Spesifikasi Server Minimum**
- **RAM:** 512 MB (cukup lega karena tidak ada browser yang berjalan; proses inti biasanya memakai ~50–100 MB)
- **CPU:** 1 vCPU
- **Storage:** 1 GB ruang kosong (aplikasi + database SQLite tumbuh sangat lambat karena sifatnya event-based, bukan penyimpanan media permanen)

**Sistem Operasi**
- Linux (Ubuntu 20.04+, Debian 11+, atau distribusi lain yang mendukung Docker) — direkomendasikan untuk produksi
- Windows/macOS via Docker Desktop — didukung untuk pengembangan lokal

---

## 6. INTERACTIVE API DOCUMENTATION

Semua endpoint (kecuali halaman QR) membutuhkan header berikut:

```
X-API-Key: <API_KEY>
```

---

### 6.1 `POST /api/v1/messages/send-text`
Mengirim pesan teks ke satu nomor WhatsApp.

**Request Body**
```json
{
  "to": "6281234567890",
  "text": "Halo! Ini pesan notifikasi otomatis dari sistem Anda."
}
```

**Contoh cURL**
```bash
curl -X POST https://gateway-anda.com/api/v1/messages/send-text \
  -H "X-API-Key: <API_KEY>" \
  -H "Content-Type: application/json" \
  -d '{"to":"6281234567890","text":"Halo! Ini pesan notifikasi otomatis dari sistem Anda."}'
```

**Response Sukses (202)**
```json
{
  "success": true,
  "data": {
    "messageId": "3EB0C767D...",
    "timestamp": 1751500000000
  }
}
```

**Response Error — nomor belum terhubung (409)**
```json
{
  "success": false,
  "error": { "code": "NOT_CONNECTED", "message": "WhatsApp session is not connected" }
}
```

**Response Error — validasi gagal (422)**
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request body",
    "details": [{ "field": "to", "message": "digits only, no + or spaces" }]
  }
}
```

---

### 6.2 `POST /api/v1/messages/send-media`
Mengirim media (gambar, video, audio, dokumen) via Remote URL atau Base64.

**Request Body — via Remote URL**
```json
{
  "to": "6281234567890",
  "media": { "url": "https://contoh.com/invoice.jpg" },
  "mimeType": "image/jpeg",
  "caption": "Invoice pesanan #1023"
}
```

**Request Body — via Base64**
```json
{
  "to": "6281234567890",
  "media": { "base64": "/9j/4AAQSkZJRgABAQAAAQ..." },
  "mimeType": "image/jpeg",
  "fileName": "invoice.jpg",
  "caption": "Invoice pesanan #1023"
}
```

**Contoh cURL**
```bash
curl -X POST https://gateway-anda.com/api/v1/messages/send-media \
  -H "X-API-Key: <API_KEY>" \
  -H "Content-Type: application/json" \
  -d '{"to":"6281234567890","media":{"url":"https://contoh.com/invoice.jpg"},"mimeType":"image/jpeg","caption":"Invoice pesanan #1023"}'
```

**Response Sukses (202)**
```json
{
  "success": true,
  "data": { "messageId": "3EB0C768E...", "timestamp": 1751500005000 }
}
```

**Response Error — file terlalu besar (413)**
```json
{
  "success": false,
  "error": { "code": "MEDIA_TOO_LARGE", "message": "Media exceeds the configured size limit" }
}
```

---

### 6.3 `GET /auth/qr`
Halaman HTML minimalis untuk autentikasi nomor WhatsApp. Cukup buka URL ini di browser — **tidak perlu header Authorization, tidak perlu curl/Postman.**

```
GET https://gateway-anda.com/auth/qr
```

Halaman akan menampilkan QR code jika nomor belum terhubung, dan otomatis memperbarui status menjadi "Terhubung sebagai +62812xxxxxxx" setelah Anda scan lewat aplikasi WhatsApp di ponsel.

---

### 6.4 `GET /api/v1/status`
Mengecek status koneksi WhatsApp sekaligus statistik antrian webhook.

**Contoh cURL**
```bash
curl -X GET https://gateway-anda.com/api/v1/status \
  -H "X-API-Key: <API_KEY>"
```

**Response Sukses (200)**
```json
{
  "success": true,
  "data": {
    "state": "connected",
    "linkedNumber": "6281234567890",
    "outbox": {
      "pending": 2,
      "sent": 1540,
      "dead": 0
    }
  }
}
```

> Field `state` bisa bernilai `disconnected`, `connecting`, `qr_pending`, `connected`, atau `logged_out`.

---

### 6.5 `GET /health`
Endpoint health-check sederhana untuk kebutuhan monitoring infrastruktur (mis. Docker healthcheck, uptime monitor). **Tidak membutuhkan header Authorization.**

**Contoh cURL**
```bash
curl -X GET https://gateway-anda.com/health
```

**Response Sukses (200)**
```json
{ "status": "ok" }
```

---

### 6.6 Webhook Configuration — `POST /api/v1/webhooks/config`
Daftarkan URL server Anda di sini agar gateway tahu ke mana harus mengirim setiap event (pesan masuk, perubahan status pengiriman).

**Request Body**
```json
{
  "targetUrl": "https://sistem-anda.com/webhooks/whatsapp",
  "secret": "rahasia-minimal-16-karakter",
  "subscribedEvents": ["message.inbound", "message.status"],
  "isActive": true
}
```

**Contoh cURL**
```bash
curl -X POST https://gateway-anda.com/api/v1/webhooks/config \
  -H "X-API-Key: <API_KEY>" \
  -H "Content-Type: application/json" \
  -d '{"targetUrl":"https://sistem-anda.com/webhooks/whatsapp","secret":"rahasia-minimal-16-karakter","subscribedEvents":["message.inbound","message.status"],"isActive":true}'
```

**Response Sukses (200)**
```json
{
  "success": true,
  "data": {
    "id": "wh_9f2a...",
    "targetUrl": "https://sistem-anda.com/webhooks/whatsapp",
    "subscribedEvents": ["message.inbound", "message.status"],
    "isActive": true
  }
}
```
> Catatan: field `secret` tidak pernah dikembalikan di response mana pun setelah didaftarkan (write-only) — ini demi keamanan.

**Format Payload Event yang Akan Anda Terima**

Setiap kali ada event, gateway akan mengirim `POST` ke `targetUrl` Anda dengan body:

```json
{
  "id": "evt_7a1c...",
  "event": "message.inbound",
  "timestamp": 1751500010000,
  "data": {
    "from": "6281234567890",
    "text": "Terima kasih infonya!"
  }
}
```

Setiap request webhook juga menyertakan dua header penting:
- `X-Webhook-Signature: sha256=<hex>` — HMAC-SHA256 dari body mentah menggunakan `secret` yang Anda daftarkan, untuk memverifikasi bahwa request benar-benar dari gateway Anda.
- `X-Webhook-Id: <id>` — ID unik per event, gunakan ini untuk **deduplikasi** di sisi Anda (karena sistem retry menjamin pengiriman *at-least-once*, ada kemungkinan kecil duplikasi jika terjadi restart di tengah pengiriman).

---

## 7. 1-CLICK INSTALLATION GUIDE (Docker)

**Langkah 1 — Siapkan `docker-compose.yml`**
```yaml
version: "3.8"
services:
  gateway:
    build: .
    ports:
      - "3000:3000"
    volumes:
      - gateway-data:/app/data
    env_file:
      - .env
    restart: unless-stopped

volumes:
  gateway-data:
```

**Langkah 2 — Siapkan file `.env`** (salin dari `.env.example`, isi sesuai kebutuhan)

**Langkah 3 — Jalankan**
```bash
docker-compose up -d
```

**Langkah 4 — Autentikasi**
Buka `http://ip-server-anda:3000/auth/qr` di browser, scan dengan aplikasi WhatsApp di ponsel Anda.

**Langkah 5 — Selesai**
Gateway Anda siap menerima request API. Data sesi WhatsApp tersimpan di volume `gateway-data` — aman meski Anda menjalankan `docker-compose down` lalu `up` lagi.

---

## 8. FAQ (Objection Handling)

**Apakah ada dashboard admin?**
Tidak. Produk ini murni **API-first**, dirancang untuk developer yang mengintegrasikan notifikasi WhatsApp ke sistem mereka sendiri. Satu-satunya antarmuka visual adalah halaman scan QR di `/auth/qr` — tidak ada dashboard tambahan untuk dikelola.

**Apakah support multi-nomor?**
Versi ini (v1) dirancang untuk **satu nomor WhatsApp per instalasi**. Dukungan multi-nomor ada di roadmap sebagai fitur tier Pro di masa depan.

**Apakah butuh Redis?**
Tidak. Semua kebutuhan reliability — termasuk sistem antrian webhook — ditangani lewat **SQLite**. Anda tidak perlu meng-install atau mengelola service tambahan apa pun.

**Apakah aman digunakan untuk WhatsApp Business resmi?**
Produk ini menggunakan Baileys, sebuah implementasi protokol WhatsApp Web yang tidak resmi (bukan WhatsApp Business API resmi dari Meta). Gunakan secara bertanggung jawab — pengiriman pesan massal/spam berisiko menyebabkan nomor Anda diblokir oleh WhatsApp.

**Kalau server saya down beberapa menit, apakah notifikasi hilang?**
Tidak. Setiap event tersimpan di database **sebelum** dicoba dikirim (Outbox Pattern). Begitu server Anda kembali online, event yang tertunda akan otomatis dikirim ulang mengikuti jadwal retry.

---

## Catatan Konsistensi (diperbarui — sudah diverifikasi terhadap kode aktual)

Kedua isu yang sebelumnya ditandai sudah diselaraskan ke kode yang telah diimplementasi:

1. **Endpoint status** — dokumen ini sekarang memakai `GET /api/v1/status` (dengan auth, statistik outbox) dan `GET /health` (tanpa auth, murni liveness check untuk Docker/monitoring), keduanya didokumentasikan terpisah di bagian 6.4 dan 6.5, sesuai implementasi aktual.
2. **Nama endpoint webhook config** — tetap `POST /api/v1/webhooks/config`, konsisten dengan pola `/api/v1/*` lainnya.
3. **Field `outbox.sent`** — dikonfirmasi sudah dihitung oleh `outbox.repository.counts()` di kode aktual, jadi contoh response di bagian 6.4 valid apa adanya.

Dokumen ini siap dipakai sebagai draft final Item Description / Landing Page untuk listing CodeCanyon. Yang tersisa hanya polesan non-teknis: ganti `[Nama Produk Anda]` dan URL contoh (`gateway-anda.com`) sebelum publish.
