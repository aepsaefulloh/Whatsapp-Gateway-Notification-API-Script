import type { WAMessage, WAMessageUpdate } from '@whiskeysockets/baileys';
import type { NormalizedWaEvent } from '../../events/event-bus.js';

export function mapInboundMessages(messages: WAMessage[], sessionId: string): NormalizedWaEvent[] {
  return messages
    .filter((m) => !m.key.fromMe && m.key.remoteJid != null)
    .map((m) => ({
      type: 'message.inbound' as const,
      sessionId,
      timestamp: toEpochMs(m.messageTimestamp),
      data: {
        id: m.key.id ?? '',
        from: m.key.remoteJid ?? '',
        participant: m.key.participant ?? null,
        pushName: m.pushName ?? null,
        message: (m.message ?? null) as Record<string, unknown> | null,
      },
    }));
}

export function mapMessageUpdates(
  updates: WAMessageUpdate[],
  sessionId: string,
): NormalizedWaEvent[] {
  return updates
    .filter((u) => u.update.status != null)
    .map((u) => ({
      type: 'message.status' as const,
      sessionId,
      timestamp: Date.now(),
      data: {
        id: u.key.id ?? '',
        to: u.key.remoteJid ?? '',
        fromMe: u.key.fromMe ?? false,
        status: u.update.status as number,
      },
    }));
}

// Baileys timestamps are Unix seconds; Long objects have .toNumber()
function toEpochMs(ts: unknown): number {
  if (ts == null) return Date.now();
  const secs =
    typeof ts === 'object' && ts !== null && 'toNumber' in ts
      ? (ts as { toNumber(): number }).toNumber()
      : Number(ts);
  return secs * 1000;
}
