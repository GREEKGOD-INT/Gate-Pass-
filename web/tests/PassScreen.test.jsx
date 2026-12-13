import { render, screen, act } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

const getPass = vi.fn();
vi.mock('../src/api', () => ({ api: { getPass: (...a) => getPass(...a) } }));
vi.mock('../src/student/device', () => ({ signPayload: vi.fn(async () => 'sig') }));

import PassScreen from '../src/student/PassScreen';

describe('PassScreen QR refresh', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    let n = 0;
    getPass.mockReset();
    getPass.mockImplementation(async () => ({ credential: `cred-${++n}` }));
  });
  afterEach(() => vi.useRealTimers());

  it('shows a countdown and fetches a new code every 20 seconds', async () => {
    render(<PassScreen />);
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(getPass).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('countdown')).toHaveTextContent(/New code in \d+s/);

    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.getByTestId('countdown').textContent).toMatch(/1[4-5]s/);

    await act(async () => { await vi.advanceTimersByTimeAsync(16000); });
    expect(getPass).toHaveBeenCalledTimes(2);
  });

  it('fetches a fresh code when the phone wakes up', async () => {
    render(<PassScreen />);
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(getPass).toHaveBeenCalledTimes(2);
  });
});
