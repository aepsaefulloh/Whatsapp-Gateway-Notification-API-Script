import {
  makeWASocket,
  DisconnectReason,
  fetchLatestBaileysVersion,
  type WASocket,
  type WAMediaUpload,
} from '@whiskeysockets/baileys';
import { EventEmitter } from 'node:events';
import { eventBus, type NormalizedWaEvent } from '../../events/event-bus.js';
import { NotConnectedError, ConflictError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import type {
  IWhatsAppProvider,
  ConnectionState,
  QrResult,
  SendResult,
  MediaPayload,
} from '../whatsapp.provider.js';
import type { ISessionRepository } from '../../repositories/session.repository.js';
import { makeBaileysAuthState } from './auth-state.js';
import { mapInboundMessages, mapMessageUpdates } from './event-mapper.js';

const RECONNECT_BASE_MS = 3_000;
const RECONNECT_MAX_MS = 30_000;

export class BaileysProvider implements IWhatsAppProvider {
  private sock: WASocket | undefined;
  private state: ConnectionState = 'disconnected';
  private latestQr: string | undefined;
  private linkedNumber: string | undefined;
  private readonly qrWaiters: Array<(r: QrResult) => void> = [];
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly sessionRepo: ISessionRepository) {}

  async connect(): Promise<void> {
    await this.doConnect();
  }

  getConnectionState(): ConnectionState {
    return this.state;
  }

  getQr(): string | undefined {
    return this.latestQr;
  }

  getLinkedNumber(): string | undefined {
    return this.linkedNumber;
  }

  async requestQr(): Promise<QrResult> {
    if (this.state === 'connected') throw new ConflictError('Already connected');
    if (this.latestQr) return { qr: this.latestQr, expiresAt: Date.now() + 60_000 };
    return new Promise((resolve) => this.qrWaiters.push(resolve));
  }

  async sendText(toJid: string, text: string): Promise<SendResult> {
    const sock = this.requireConnected();
    const result = await sock.sendMessage(toJid, { text });
    return toSendResult(result);
  }

  async sendMedia(payload: MediaPayload): Promise<SendResult> {
    const sock = this.requireConnected();
    const content = buildMediaContent(payload);
    const result = await sock.sendMessage(payload.to, content as Parameters<typeof sock.sendMessage>[1]);
    return toSendResult(result);
  }

  onEvent(handler: (event: NormalizedWaEvent) => void): void {
    eventBus.on('wa_event', handler);
  }

  async disconnect(): Promise<void> {
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    this.reconnectAttempt = 0;
    if (this.sock) {
      (this.sock.ev as unknown as EventEmitter).removeAllListeners();
      this.sock = undefined;
    }
    this.state = 'disconnected';
  }

  // ─── private ────────────────────────────────────────────────────────────────

  private async doConnect(): Promise<void> {
    if (this.sock) return;

    const { state, saveCreds } = await makeBaileysAuthState(this.sessionRepo);
    const { version } = await fetchLatestBaileysVersion();

    this.setState('connecting');
    const sock = makeWASocket({ version, auth: state, printQRInTerminal: false });
    this.sock = sock;

    sock.ev.on('creds.update', () => {
      void saveCreds();
    });

    sock.ev.on('connection.update', (update) => {
      void this.handleConnectionUpdate(update);
    });

    sock.ev.on('messages.upsert', ({ messages, type }) => {
      if (type !== 'notify') return;
      for (const evt of mapInboundMessages(messages, 'default')) {
        eventBus.emit('wa_event', evt);
      }
    });

    sock.ev.on('messages.update', (updates) => {
      for (const evt of mapMessageUpdates(updates, 'default')) {
        eventBus.emit('wa_event', evt);
      }
    });
  }

  private async handleConnectionUpdate(update: {
    connection?: string;
    qr?: string;
    lastDisconnect?: { error?: unknown };
    isNewLogin?: boolean;
  }): Promise<void> {
    const { connection, qr, lastDisconnect } = update;

    if (qr) {
      this.latestQr = qr;
      this.setState('qr_pending');
      const result: QrResult = { qr, expiresAt: Date.now() + 60_000 };
      const waiters = this.qrWaiters.splice(0);
      for (const resolve of waiters) resolve(result);
    }

    if (connection === 'open') {
      this.reconnectAttempt = 0;
      this.latestQr = undefined;
      this.linkedNumber = extractPhoneNumber(this.sock?.user?.id);
      this.setState('connected');
      await this.sessionRepo.setConnectionState('connected', this.linkedNumber);
      logger.info({ linkedNumber: this.linkedNumber }, 'WhatsApp connected');
    }

    if (connection === 'close') {
      const statusCode = (
        lastDisconnect?.error as { output?: { statusCode?: number } } | undefined
      )?.output?.statusCode;

      (this.sock?.ev as unknown as EventEmitter | undefined)?.removeAllListeners();
      this.sock = undefined;

      if (statusCode === DisconnectReason.loggedOut) {
        await this.sessionRepo.clear();
        this.setState('logged_out');
        logger.warn('WhatsApp logged out — QR re-scan required');
      } else {
        this.setState('disconnected');
        this.scheduleReconnect();
      }
    }
  }

  private setState(s: ConnectionState): void {
    this.state = s;
  }

  private scheduleReconnect(): void {
    const delay = Math.min(
      RECONNECT_BASE_MS * Math.pow(2, this.reconnectAttempt),
      RECONNECT_MAX_MS,
    );
    this.reconnectAttempt = Math.min(this.reconnectAttempt + 1, 8);
    logger.info({ delay, attempt: this.reconnectAttempt }, 'Scheduling reconnect');
    this.reconnectTimer = setTimeout(() => {
      void this.doConnect();
    }, delay);
  }

  private requireConnected(): WASocket {
    if (this.state !== 'connected' || !this.sock) throw new NotConnectedError();
    return this.sock;
  }
}

// ─── helpers ──────────────────────────────────────────────────────────────────

function toSendResult(result: { key: { id?: string | null }; messageTimestamp?: unknown } | undefined): SendResult {
  if (!result) throw new Error('sendMessage returned no result');
  const ts =
    result.messageTimestamp != null
      ? typeof result.messageTimestamp === 'object' && 'toNumber' in (result.messageTimestamp as object)
        ? (result.messageTimestamp as { toNumber(): number }).toNumber()
        : Number(result.messageTimestamp)
      : Math.floor(Date.now() / 1000);
  return { messageId: result.key.id ?? '', timestamp: ts * 1000 };
}

function buildMediaContent(payload: MediaPayload): { image: WAMediaUpload; caption?: string } | { video: WAMediaUpload; caption?: string } | { audio: WAMediaUpload; ptt: false } | { document: WAMediaUpload; mimetype: string; fileName?: string } {
  const src: WAMediaUpload = 'url' in payload.media ? { url: payload.media.url } : payload.media.data;
  const cap = payload.caption;

  if (payload.mimeType.startsWith('image/')) {
    return cap !== undefined ? { image: src, caption: cap } : { image: src };
  }
  if (payload.mimeType.startsWith('video/')) {
    return cap !== undefined ? { video: src, caption: cap } : { video: src };
  }
  if (payload.mimeType.startsWith('audio/')) {
    return { audio: src, ptt: false };
  }
  const fn = payload.fileName;
  return fn !== undefined
    ? { document: src, mimetype: payload.mimeType, fileName: fn }
    : { document: src, mimetype: payload.mimeType };
}

function extractPhoneNumber(jid: string | undefined): string | undefined {
  if (!jid) return undefined;
  return jid.split('@')[0]?.split(':')[0];
}
