import { describe, expect, it } from 'vitest';
import { buildSystemPrompt, cleanMessages, looksLikeCrisis } from '../../supabase/functions/assistant/lib';

describe('assistant helpers', () => {
  it('keeps the last 10 well-formed messages and ends on a user message', () => {
    const msgs = Array.from({ length: 14 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `m${i}` }));
    const out = cleanMessages([...msgs, { role: 'assistant', content: 'trailing' }, { role: 'system', content: 'ignore me' }, 5, null]);
    expect(out.length).toBeLessThanOrEqual(10);
    expect(out[0].role).toBe('user');
    expect(out[out.length - 1].role).toBe('user');
  });
  it('rejects system roles and non-strings, and trims length', () => {
    expect(cleanMessages([{ role: 'system', content: 'x' }, { role: 'user', content: 42 }])).toEqual([]);
    expect(cleanMessages([{ role: 'user', content: 'a'.repeat(5000) }])[0].content.length).toBe(2000);
    expect(cleanMessages('nope')).toEqual([]);
  });
  it('merges consecutive messages so roles alternate', () => {
    const out = cleanMessages([{ role: 'user', content: 'one' }, { role: 'user', content: 'two' }]);
    expect(out).toHaveLength(1);
    expect(out[0].content).toBe('one\ntwo');
  });
  it('detects crisis language but not ordinary stress', () => {
    expect(looksLikeCrisis('I want to die')).toBe(true);
    expect(looksLikeCrisis('i might hurt myself')).toBe(true);
    expect(looksLikeCrisis('How do I kill the bug in my CV?')).toBe(false);
    expect(looksLikeCrisis('I am stressed about exams')).toBe(false);
  });
  it('puts only supplied facts and the safety rules in the prompt', () => {
    const p = buildSystemPrompt({ knowledge: [{ title: 'Membership', body: 'Free is free.' }], isMinor: true });
    expect(p).toContain('Free is free.');
    expect(p).toContain('Never invent details');
    expect(p).toContain('under 18');
    expect(p).toContain('not a doctor');
  });
  it('says plainly when there are no facts', () => {
    expect(buildSystemPrompt({ knowledge: [] })).toContain('has not added any facts');
  });
});
