import { EventEmitter } from 'node:events';
import type { WaEventType } from '../config/constants.js';

export interface NormalizedWaEvent {
  type: WaEventType;
  sessionId: string;
  data: Record<string, unknown>;
  timestamp: number;
}

// ponytail: typed singleton around Node EventEmitter; upgrade to a broker if multi-process needed
class WaEventBus extends EventEmitter {
  override emit(event: 'wa_event', payload: NormalizedWaEvent): boolean {
    return super.emit(event, payload);
  }

  override on(event: 'wa_event', listener: (payload: NormalizedWaEvent) => void): this {
    return super.on(event, listener);
  }
}

export const eventBus = new WaEventBus();
