import type { IWhatsAppProvider, QrResult, ConnectionState } from '../providers/whatsapp.provider.js';
import type { IOutboxRepository } from '../repositories/outbox.repository.js';

export interface StatusResult {
  state: ConnectionState;
  linkedNumber: string | undefined;
  outbox: { pending: number; dead: number };
}

export class AuthService {
  constructor(
    private readonly provider: IWhatsAppProvider,
    private readonly outboxRepo: IOutboxRepository,
  ) {}

  requestQr(): Promise<QrResult> {
    return this.provider.requestQr();
  }

  getStatus(): StatusResult {
    return {
      state: this.provider.getConnectionState(),
      linkedNumber: this.provider.getLinkedNumber(),
      outbox: this.outboxRepo.counts(),
    };
  }
}
