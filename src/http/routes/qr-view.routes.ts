import type { FastifyInstance } from 'fastify';
import QRCode from 'qrcode';
import type { IWhatsAppProvider } from '../../providers/whatsapp.provider.js';

export async function qrViewRoutes(
  app: FastifyInstance,
  opts: { provider: IWhatsAppProvider },
): Promise<void> {
  app.get('/auth/qr', async (_req, reply) => {
    const state = opts.provider.getConnectionState();
    const linkedNumber = opts.provider.getLinkedNumber();
    const rawQr = opts.provider.getQr();

    let qrDataUrl = '';
    if (rawQr) {
      qrDataUrl = await QRCode.toDataURL(rawQr, { width: 256 });
    }

    await reply.type('text/html').send(renderPage(state, linkedNumber, qrDataUrl));
  });
}

function renderPage(state: string, linkedNumber: string | undefined, qrDataUrl: string): string {
  const body =
    state === 'connected'
      ? `<p class="ok">&#10003; Connected as <strong>${linkedNumber ?? 'unknown'}</strong></p>`
      : qrDataUrl
        ? `<p>Scan this QR code in WhatsApp &rarr; Linked Devices &rarr; Link a Device</p>
           <img src="${qrDataUrl}" alt="WhatsApp QR" width="256" height="256">`
        : `<p class="dim">${state === 'logged_out' ? 'Logged out. Restart the server to re-link.' : 'Waiting for QR code&hellip;'}</p>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="refresh" content="4">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>WhatsApp Gateway — Link Device</title>
  <style>
    body{font-family:system-ui,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f5f5f5;color:#222}
    h1{font-size:1.2rem;margin-bottom:1rem}
    img{border-radius:12px;box-shadow:0 2px 12px rgba(0,0,0,.15)}
    .ok{color:#25d366;font-size:1.1rem}
    .dim{color:#888}
    p{text-align:center;max-width:300px}
  </style>
</head>
<body>
  <h1>WhatsApp Gateway</h1>
  ${body}
</body>
</html>`;
}
