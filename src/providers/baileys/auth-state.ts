import {
  initAuthCreds,
  type AuthenticationState,
  type AuthenticationCreds,
  type SignalDataTypeMap,
} from '@whiskeysockets/baileys';
import type { ISessionRepository } from '../../repositories/session.repository.js';

export async function makeBaileysAuthState(repo: ISessionRepository): Promise<{
  state: AuthenticationState;
  saveCreds: () => Promise<void>;
}> {
  const savedCreds = await repo.loadCreds();
  const creds = (
    savedCreds != null ? savedCreds : initAuthCreds()
  ) as unknown as AuthenticationCreds;

  const state: AuthenticationState = {
    creds,
    keys: {
      get: async <T extends keyof SignalDataTypeMap>(
        type: T,
        ids: string[],
      ): Promise<{ [id: string]: SignalDataTypeMap[T] }> => {
        const data = await repo.getKeys(type as string, ids);
        return data as { [id: string]: SignalDataTypeMap[T] };
      },

      set: async (
        data: Partial<{ [T in keyof SignalDataTypeMap]: { [id: string]: SignalDataTypeMap[T] } }>,
      ): Promise<void> => {
        for (const [type, typeData] of Object.entries(data)) {
          if (typeData != null) {
            await repo.setKeys(type, typeData as Record<string, unknown>);
          }
        }
      },

    },
  };

  const saveCreds = async (): Promise<void> => {
    await repo.saveCreds(state.creds as unknown as Record<string, unknown>);
  };

  return { state, saveCreds };
}
