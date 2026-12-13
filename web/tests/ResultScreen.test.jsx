import { render, screen, fireEvent } from '@testing-library/react';
import { vi, describe, it, expect } from 'vitest';
import ResultScreen from '../src/scanner/ResultScreen';

describe('ResultScreen', () => {
  it.each([
    ['ok', 'green', 'ALLOWED'],
    ['already_used', 'amber', 'ALREADY USED'],
    ['invalid', 'red', 'INVALID'],
    ['expired', 'red', 'EXPIRED'],
  ])('%s shows %s', (result, tone, title) => {
    render(<ResultScreen result={result} scannerId="SCN-1" onNext={() => {}} />);
    expect(screen.getByRole('alertdialog')).toHaveAttribute('data-tone', tone);
    expect(screen.getByText(title)).toBeInTheDocument();
    expect(screen.getByText('Scanner SCN-1')).toBeInTheDocument();
  });

  it('calls onNext', () => {
    const onNext = vi.fn();
    render(<ResultScreen result="ok" scannerId="S" onNext={onNext} />);
    fireEvent.click(screen.getByText('Scan next'));
    expect(onNext).toHaveBeenCalled();
  });
});
