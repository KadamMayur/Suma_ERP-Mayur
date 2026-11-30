import { describe, expect, it } from 'vitest';
import { errorMessage, isTimeoutError } from '@/services/api';

describe('errorMessage', () => {
  it('surfaces HTTP status when the server response has no API message', () => {
    const error = { response: { status: 413, statusText: 'Payload Too Large', data: {} } };

    expect(errorMessage(error)).toBe('Request failed with HTTP 413 Payload Too Large.');
  });

  it('surfaces unexpected client-side error details', () => {
    expect(errorMessage(new Error('Workbook response was empty'))).toBe('Workbook response was empty');
  });

  it('identifies client request timeouts', () => {
    expect(isTimeoutError({ isAxiosError: true, code: 'ECONNABORTED' })).toBe(true);
    expect(isTimeoutError({ isAxiosError: true, code: 'ERR_NETWORK' })).toBe(false);
  });
});
