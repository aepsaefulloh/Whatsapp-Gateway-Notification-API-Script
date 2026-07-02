import { env } from '../config/env.js';
import { MIME_ALLOWLIST } from '../config/constants.js';
import { NotConnectedError, PayloadTooLargeError, UnprocessableError } from '../lib/errors.js';
import type { IWhatsAppProvider, SendResult } from '../providers/whatsapp.provider.js';
import type { SendTextInput, SendMediaInput } from '../schemas/message.schema.js';

export class MessageService {
  constructor(private readonly provider: IWhatsAppProvider) {}

  async sendText(input: SendTextInput): Promise<SendResult> {
    this.requireConnected();
    return this.provider.sendText(toJid(input.to), input.text);
  }

  async sendMedia(input: SendMediaInput): Promise<SendResult> {
    this.requireConnected();

    if (!MIME_ALLOWLIST.includes(input.mimeType)) {
      throw new UnprocessableError(`MIME type not allowed: ${input.mimeType}`);
    }

    if ('base64' in input.media) {
      const buf = Buffer.from(input.media.base64, 'base64');
      if (buf.byteLength > env.MEDIA_MAX_BYTES) throw new PayloadTooLargeError();
      return this.provider.sendMedia({
        to: toJid(input.to),
        media: { data: buf },
        mimeType: input.mimeType,
        ...(input.fileName !== undefined ? { fileName: input.fileName } : {}),
        ...(input.caption !== undefined ? { caption: input.caption } : {}),
      });
    }

    return this.provider.sendMedia({
      to: toJid(input.to),
      media: { url: input.media.url },
      mimeType: input.mimeType,
      ...(input.fileName !== undefined ? { fileName: input.fileName } : {}),
      ...(input.caption !== undefined ? { caption: input.caption } : {}),
    });
  }

  private requireConnected(): void {
    if (this.provider.getConnectionState() !== 'connected') throw new NotConnectedError();
  }
}

function toJid(e164: string): string {
  return `${e164}@s.whatsapp.net`;
}
