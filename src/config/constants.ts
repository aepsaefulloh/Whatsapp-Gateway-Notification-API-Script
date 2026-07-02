export const RETRY_CEILING = 5 as const;

export const MIME_ALLOWLIST = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'audio/mpeg',
  'audio/ogg',
  'application/pdf',
] as const;

export type AllowedMimeType = (typeof MIME_ALLOWLIST)[number];

export const WA_EVENT_TYPES = {
  MESSAGE_INBOUND: 'message.inbound',
  MESSAGE_STATUS: 'message.status',
} as const;

export type WaEventType = (typeof WA_EVENT_TYPES)[keyof typeof WA_EVENT_TYPES];
