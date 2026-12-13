// All backend calls live here. Set VITE_USE_MOCK=false to hit the real API.
// Endpoint shapes below are the assumed contract; adjust when Person A/B confirm it.
import { getSession, USE_MOCK } from './auth';

const BASE = import.meta.env.VITE_API_BASE_URL || '';
const wait = (ms = 250) => new Promise((r) => setTimeout(r, ms));

/* ---------------- real calls ---------------- */
async function http(path, { method = 'GET', body } = {}) {
  const session = await getSession();
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(session?.token ? { Authorization: session.token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  // /checkin may answer 4xx with {result:'invalid'}; let callers read it
  if (!res.ok && !data.result) throw new Error(data.error || data.message || `Request failed (${res.status})`);
  return data;
}

/* ---------------- mock backend ---------------- */
const mockDb = {
  myRequests: [
    { id: 'r-100', reason: 'Home visit', date: '2026-12-20', from: '09:00', to: '18:00', status: 'approved' },
    { id: 'r-101', reason: 'Doctor appointment', date: '2026-12-22', from: '10:00', to: '13:00', status: 'pending' },
  ],
  pending: [
    {
      id: 'r-201', reason: 'Family function', date: '2026-12-21', from: '08:00', to: '20:00',
      student: { name: 'Aarav Mishra', roll: '2205123', hostel: 'KP-7', room: 'B-214', phone: '98765 43210' },
    },
    {
      id: 'r-202', reason: 'Internship interview', date: '2026-12-23', from: '07:30', to: '17:00',
      student: { name: 'Sneha Das', roll: '2205456', hostel: 'KP-3', room: 'A-105', phone: '91234 56780' },
    },
  ],
  usedCredentials: new Set(),
};

const mock = {
  async registerDevice() { await wait(); return { ok: true }; },
  async listRequests() { await wait(); return { requests: [...mockDb.pending] }; },
  async myRequests() { await wait(); return { requests: [...mockDb.myRequests] }; },
  async createRequest(body) {
    await wait();
    const item = { id: `r-${Date.now()}`, status: 'pending', ...body };
    mockDb.myRequests.unshift(item);
    return item;
  },
  async decide(id, decision) {
    await wait();
    const item = mockDb.pending.find((r) => r.id === id);
    mockDb.pending = mockDb.pending.filter((r) => r.id !== id);
    return { id, decision, student: item?.student };
  },
  async getPass() {
    await wait(150);
    return { credential: 'mock-credential-student-1', expiresAt: Date.now() + 3600_000 };
  },
  // ok the first time, already_used after that
  async checkin({ payload, scannerId }) {
    await wait(200);
    let parsed;
    try { parsed = JSON.parse(payload); } catch { return { result: 'invalid' }; }
    if (!parsed?.c || !parsed?.s) return { result: 'invalid' };
    if (mockDb.usedCredentials.has(parsed.c)) return { result: 'already_used', scannerId };
    mockDb.usedCredentials.add(parsed.c);
    return { result: 'ok', scannerId, student: { name: 'Aarav Mishra', roll: '2205123' } };
  },
};

/* ---------------- public API ---------------- */
export const api = {
  registerDevice: (publicKey) =>
    USE_MOCK ? mock.registerDevice(publicKey) : http('/device', { method: 'POST', body: { publicKey } }),
  // warden: pending requests
  listRequests: () => (USE_MOCK ? mock.listRequests() : http('/requests')),
  // student: own requests
  myRequests: () => (USE_MOCK ? mock.myRequests() : http('/requests/mine')),
  createRequest: (body) =>
    USE_MOCK ? mock.createRequest(body) : http('/requests', { method: 'POST', body }),
  decide: (id, decision) =>
    USE_MOCK ? mock.decide(id, decision) : http(`/requests/${id}/decision`, { method: 'POST', body: { decision } }),
  // KMS-signed credential for the student's approved pass
  getPass: () => (USE_MOCK ? mock.getPass() : http('/pass')),
  // result: 'ok' | 'already_used' | 'invalid' | 'expired'
  checkin: ({ payload, scannerId }) =>
    USE_MOCK ? mock.checkin({ payload, scannerId }) : http('/checkin', { method: 'POST', body: { payload, scannerId } }),
};
