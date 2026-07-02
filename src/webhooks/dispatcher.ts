export interface DeliveryTarget {
  targetUrl: string;
  secret: string;
  outboxId: string;
}

export interface DeliveryResult {
  ok: boolean;
  httpStatus?: number;
  error?: string;
}

export interface IWebhookDispatcher {
  deliver(target: DeliveryTarget, payload: Record<string, unknown>): Promise<DeliveryResult>;
}
