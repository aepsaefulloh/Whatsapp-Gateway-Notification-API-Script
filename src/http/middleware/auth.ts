import type { FastifyRequest, FastifyReply } from 'fastify';
import { UnauthorizedError, ForbiddenError } from '../../lib/errors.js';
import type { IApiKeyRepository } from '../../repositories/apikey.repository.js';

export function makeAuthHook(apiKeyRepo: IApiKeyRepository) {
  return async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    const raw = request.headers['x-api-key'];
    const plaintext = Array.isArray(raw) ? raw[0] : raw;
    if (!plaintext) throw new UnauthorizedError();

    const found = apiKeyRepo.verify(plaintext);
    if (!found) throw new UnauthorizedError();

    if (found.ipAllowlist.length > 0 && !found.ipAllowlist.includes(request.ip)) {
      throw new ForbiddenError();
    }

    apiKeyRepo.touch(found.id);
  };
}
