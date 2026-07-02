import { z } from 'zod';
import { E164 } from './common.schema.js';

export const SendTextRequest = z.object({
  to: E164,
  text: z.string().min(1).max(4096),
});

export const SendMediaRequest = z.object({
  to: E164,
  media: z.union([
    z.object({ url: z.string().url() }),
    z.object({ base64: z.string().min(1) }),
  ]),
  mimeType: z.enum([
    'image/jpeg', 'image/png', 'image/webp',
    'video/mp4', 'audio/mpeg', 'audio/ogg', 'application/pdf',
  ]),
  fileName: z.string().max(255).optional(),
  caption: z.string().max(1024).optional(),
});

export type SendTextInput = z.infer<typeof SendTextRequest>;
export type SendMediaInput = z.infer<typeof SendMediaRequest>;
