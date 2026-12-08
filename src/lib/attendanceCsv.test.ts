import { describe, expect, it } from 'vitest';
import { parseAttendanceReport, parseDuration } from './attendanceCsv';

describe('parseDuration', () => {
  it('handles the formats providers use', () => {
    expect(parseDuration('50')).toBe(50);
    expect(parseDuration('50 min')).toBe(50);
    expect(parseDuration('1h 5m')).toBe(65);
    expect(parseDuration('1 hr 5 min 30 sec')).toBe(65);
    expect(parseDuration('00:50:12')).toBe(50);
    expect(parseDuration('abc')).toBeNull();
  });
});

describe('parseAttendanceReport', () => {
  it('reads a Zoom-style export with a header', () => {
    const csv = 'Name (original name),Email,Join time,Leave time,Duration (minutes)\nAmina,amina@x.com,10:00,10:50,50\nBilal,bilal@x.com,10:05,10:35,30';
    expect(parseAttendanceReport(csv).rows).toEqual([{ email: 'amina@x.com', minutes: 50 }, { email: 'bilal@x.com', minutes: 30 }]);
  });
  it('sums rejoins and lowercases emails', () => {
    const csv = 'Email,Duration\nAmina@X.com,20\namina@x.com,15';
    expect(parseAttendanceReport(csv).rows).toEqual([{ email: 'amina@x.com', minutes: 35 }]);
  });
  it('reads a Teams-style tab export with text durations and quoted names', () => {
    const tsv = 'Full Name\tUser Action\tTimestamp\tDuration\tEmail\n"Khan, Amina"\tJoined\t10:00\t1h 5m\tamina@x.com';
    expect(parseAttendanceReport(tsv).rows).toEqual([{ email: 'amina@x.com', minutes: 65 }]);
  });
  it('reads a plain email,minutes list and skips junk lines', () => {
    const r = parseAttendanceReport('amina@x.com, 45\nnot a row\nbilal@x.com,30');
    expect(r.rows).toHaveLength(2); expect(r.skipped).toBe(1);
  });
  it('keeps a participant with no readable duration', () => {
    expect(parseAttendanceReport('amina@x.com').rows).toEqual([{ email: 'amina@x.com', minutes: null }]);
  });
});
