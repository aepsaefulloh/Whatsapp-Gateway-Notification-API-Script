import type { FastifyError, FastifyRequest, FastifyReply } from 'fastify';
import { AppError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';

export function errorHandler(
  error: FastifyError | Error,
  _req: FastifyRequest,
  reply: FastifyReply,
): void {
  if (error instanceof AppError) {
    void reply.status(error.httpStatus).send({
      success: false,
      error: { code: error.code, message: error.message },
    });
    return;
  }

  const fe = error as FastifyError;

  if (fe.validation) {
    void reply.status(422).send({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Validation failed', details: fe.validation },
    });
    return;
  }

  // Pass through known Fastify 4xx errors (body too large, method not allowed, etc.)
  if (typeof fe.statusCode === 'number' && fe.statusCode >= 400 && fe.statusCode < 500) {
    void reply.status(fe.statusCode).send({
      success: false,
      error: { code: fe.code ?? 'REQUEST_ERROR', message: fe.message },
    });
    return;
  }

  logger.error({ err: error }, 'Unhandled error');
  void reply.status(500).send({
    success: false,
    error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
  });
}
