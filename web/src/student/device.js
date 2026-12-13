import { api } from '../api';
import { exportPublicKey, getOrCreateDeviceKey, markRegistered, signText } from '../shared/deviceKey';

// On first login: make the key pair and register the public key with POST /device.
export async function ensureDevice() {
  const record = await getOrCreateDeviceKey();
  if (!record.registered) {
    const res = await api.registerDevice(await exportPublicKey(record.publicKey));
    if (!res?.ok) throw new Error('Could not register this device');
    await markRegistered(record);
  }
  return record;
}

export async function signPayload(text) {
  const record = await ensureDevice();
  return signText(record.privateKey, text);
}
