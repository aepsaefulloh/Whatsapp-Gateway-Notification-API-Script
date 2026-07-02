import type { NormalizedWaEvent } from '../events/event-bus.js';

export type ConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'qr_pending'
  | 'connected'
  | 'logged_out';

export interface QrResult {
  qr: string;
  expiresAt: number;
}

export interface SendResult {
  messageId: string;
  timestamp: number;
}

export interface MediaPayload {
  to: string;
  media: { url: string } | { data: Buffer };
  mimeType: string;
  fileName?: string;
  caption?: string;
}

export interface IWhatsAppProvider {
  connect(): Promise<void>;
  requestQr(): Promise<QrResult>;
  getQr(): string | undefined;
  getConnectionState(): ConnectionState;
  getLinkedNumber(): string | undefined;
  sendText(toJid: string, text: string): Promise<SendResult>;
  sendMedia(payload: MediaPayload): Promise<SendResult>;
  disconnect(): Promise<void>;
  onEvent(handler: (event: NormalizedWaEvent) => void): void;
}
