import { describe, expect, it } from 'vitest';
import { confirmDialog, statusKind } from './enterprise';

describe('enterprise components', () => {
  it('maps statuses to a kind, text stays visible', () => {
    expect(statusKind('approved')).toBe('success'); expect(statusKind('under_review')).toBe('warning');
    expect(statusKind('rejected')).toBe('danger'); expect(statusKind('whatever')).toBe('neutral');
  });
  it('confirmDialog fails safe (false) when no host is mounted', async () => { expect(await confirmDialog('Delete?')).toBe(false); });
});

import { validatePrompt } from './enterprise';
describe('prompt validation', () => {
  it('requires text when required', () => { expect(validatePrompt('  ', { required: true })).toMatch(/write/i); expect(validatePrompt('ok', { required: true })).toBeNull(); });
  it('allows empty when optional, but still enforces minimum length when something is typed', () => {
    expect(validatePrompt('', { minLength: 5 })).toBeNull(); expect(validatePrompt('abc', { minLength: 5 })).toMatch(/5/); expect(validatePrompt('abcde', { minLength: 5 })).toBeNull();
  });
});
