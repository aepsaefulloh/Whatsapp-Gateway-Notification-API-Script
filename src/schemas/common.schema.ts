import { z } from 'zod';

export const E164 = z.string().regex(/^\d{7,15}$/, 'digits only, no + or spaces');

export function ok<T>(data: T): { success: true; data: T } {
  return { success: true, data };
}

export type ErrorBody = {
  success: false;
  error: { code: string; message: string; details?: unknown };
};
