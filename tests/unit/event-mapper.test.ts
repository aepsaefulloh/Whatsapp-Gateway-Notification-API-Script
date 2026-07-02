import { describe, it, expect } from 'vitest';
import type { WAMessage, WAMessageUpdate } from '@whiskeysockets/baileys';
import { mapInboundMessages, mapMessageUpdates } from '../../src/providers/baileys/event-mapper.js';

function makeMsg(overrides: Partial<WAMessage> = {}): WAMessage {
  return {
    key: { id: 'msg1', remoteJid: '628123@s.whatsapp.net', fromMe: false },
    messageTimestamp: 1_000,
    message: { conversation: 'hello' },
    ...overrides,
  } as WAMessage;
}

describe('mapInboundMessages', () => {
  it('maps incoming message to message.inbound', () => {
    const events = mapInboundMessages([makeMsg()], 'default');
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe('message.inbound');
    expect(events[0]?.sessionId).toBe('default');
    expect(events[0]?.data['from']).toBe('628123@s.whatsapp.net');
    expect(events[0]?.data['id']).toBe('msg1');
  });

  it('filters out fromMe messages', () => {
    const events = mapInboundMessages([makeMsg({ key: { id: 'x', remoteJid: '628@s.whatsapp.net', fromMe: true } })], 'default');
    expect(events).toHaveLength(0);
  });

  it('converts Unix-seconds timestamp to epoch-ms', () => {
    const events = mapInboundMessages([makeMsg({ messageTimestamp: 1_500 })], 'default');
    expect(events[0]?.timestamp).toBe(1_500_000);
  });

  it('filters messages with null remoteJid', () => {
    const events = mapInboundMessages(
      [makeMsg({ key: { id: 'x', remoteJid: undefined, fromMe: false } })],
      'default',
    );
    expect(events).toHaveLength(0);
  });

  it('returns empty array for empty input', () => {
    expect(mapInboundMessages([], 'default')).toHaveLength(0);
  });
});

describe('mapMessageUpdates', () => {
  const makeUpdate = (status?: number): WAMessageUpdate =>
    ({
      key: { id: 'msg1', remoteJid: '628@s.whatsapp.net', fromMe: true },
      update: status != null ? { status } : {},
    }) as WAMessageUpdate;

  it('maps status update to message.status', () => {
    const events = mapMessageUpdates([makeUpdate(2)], 'default');
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe('message.status');
    expect(events[0]?.data['status']).toBe(2);
    expect(events[0]?.data['id']).toBe('msg1');
  });

  it('filters updates without status field', () => {
    expect(mapMessageUpdates([makeUpdate()], 'default')).toHaveLength(0);
  });

  it('returns empty array for empty input', () => {
    expect(mapMessageUpdates([], 'default')).toHaveLength(0);
  });
});
