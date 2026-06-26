import { describe, expect, it } from 'vitest';
import { buildApplicationRuntimeUrl } from './application-runtime-url';

describe('buildApplicationRuntimeUrl', () => {
  it('uses the local applications runtime in development by default', () => {
    expect(
      buildApplicationRuntimeUrl('P5r46zx8', {
        runtimeBase: '',
        isDev: true,
        origin: 'https://cloud.centit.com',
      }),
    ).toBe('http://localhost:8888/applications/#/app/P5r46zx8');
  });

  it('uses the same-origin cloud applications runtime outside development', () => {
    expect(
      buildApplicationRuntimeUrl('P5r46zx8', {
        runtimeBase: '',
        isDev: false,
        origin: 'https://cloud.centit.com',
      }),
    ).toBe('https://cloud.centit.com/locode/v2/applications/#/app/P5r46zx8');
  });

  it('prefers an explicitly configured runtime base', () => {
    expect(
      buildApplicationRuntimeUrl('P5r46zx8', {
        runtimeBase: 'https://preview.example.com/custom-runtime',
        isDev: true,
        origin: 'https://cloud.centit.com',
      }),
    ).toBe('https://preview.example.com/custom-runtime/#/app/P5r46zx8');
  });

  it('resolves a relative configured runtime base against the current origin', () => {
    expect(
      buildApplicationRuntimeUrl('P5r46zx8', {
        runtimeBase: '/custom/applications',
        isDev: false,
        origin: 'https://example.test',
      }),
    ).toBe('https://example.test/custom/applications/#/app/P5r46zx8');
  });

  it('returns an empty string when the application id is empty', () => {
    expect(
      buildApplicationRuntimeUrl('  ', {
        runtimeBase: '',
        isDev: false,
        origin: 'https://cloud.centit.com',
      }),
    ).toBe('');
  });

  it('encodes the application id route segment', () => {
    expect(
      buildApplicationRuntimeUrl('app/with space', {
        runtimeBase: '',
        isDev: false,
        origin: 'https://cloud.centit.com',
      }),
    ).toBe('https://cloud.centit.com/locode/v2/applications/#/app/app%2Fwith%20space');
  });
});
