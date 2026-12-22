import { ChatStatusLineRefusal } from '@iveri/contracts/chat';
import { describe, expect, it } from 'vitest';

import { ChatApiError } from '../client/index.js';
import { keyTranslate } from '../testing/fixtures.js';

import {
    activeStatusLine,
    describeStatusLineError,
    STATUS_LINE_EMOJIS,
    statusLineDraftOf,
    statusLineEmojis,
    statusLineEnd,
    statusLineProblem,
    statusLineRequestOf,
    statusLineText,
    type ChatStatusLineEnd,
} from './status-line.js';

const TBILISI = 'Asia/Tbilisi';
/** Monday, 21 December 2026, 12:00 in Tbilisi (UTC+4). */
const NOON = new Date('2026-12-21T08:00:00.000Z');
const SUNDAY = new Date('2026-12-27T08:00:00.000Z');

describe('a status line', () => {
    it('is gone from the moment it ends, with nothing said by the server', () => {
        const line = { emoji: '🌴', text: 'On holiday', until: '2026-12-21T09:00:00.000Z' };

        expect(activeStatusLine(line, NOON)).toBe(line);
        expect(activeStatusLine(line, new Date(line.until))).toBeNull();
        expect(activeStatusLine({ ...line, until: null }, new Date('2030-01-01'))).not.toBeNull();
        // Absent: this server, or this reader, may not see it.
        expect(activeStatusLine(undefined, NOON)).toBeNull();
    });

    it('reads as its author wrote it, with either half missing', () => {
        expect(statusLineText({ emoji: '🌴', text: 'On holiday' })).toBe('🌴 On holiday');
        expect(statusLineText({ emoji: null, text: 'On holiday' })).toBe('On holiday');
        expect(statusLineText({ emoji: '🌴', text: null })).toBe('🌴');
    });

    it('ends with the day and the week as a calendar here has them', () => {
        const end = (choice: ChatStatusLineEnd, now = NOON): string | undefined =>
            statusLineEnd({ ...statusLineDraftOf(null, now, TBILISI), end: choice }, now, TBILISI)?.toISOString();

        expect(end('hour')).toBe('2026-12-21T09:00:00.000Z');
        expect(end('four-hours')).toBe('2026-12-21T12:00:00.000Z');
        expect(end('today')).toBe('2026-12-21T20:00:00.000Z');
        expect(end('week')).toBe('2026-12-27T20:00:00.000Z');
        expect(end('week', SUNDAY)).toBe('2026-12-27T20:00:00.000Z');
        expect(end('never')).toBeUndefined();
    });

    it('needs an emoji or words, and an end still to come', () => {
        const draft = statusLineDraftOf(null, NOON, TBILISI);
        const problem = (change: Partial<typeof draft>): string | undefined =>
            statusLineProblem({ ...draft, ...change }, NOON, TBILISI)?.key;

        expect(problem({ text: '  ' })).toBe('chat.status-line.problem.empty');
        expect(problem({ emoji: '🌴' })).toBeUndefined();
        expect(problem({ text: 'x'.repeat(81) })).toBe('chat.status-line.problem.too-long');
        expect(problem({ text: 'Away', end: 'custom', customUntil: '' })).toBe('chat.schedule.problem.missing');
        expect(problem({ text: 'Away', end: 'custom', customUntil: '2026-12-21T11:00' })).toBe(
            'chat.status-line.problem.past',
        );
    });

    it('sends nothing as null, and keeps the end it already has', () => {
        const line = { emoji: null, text: 'Away', until: '2026-12-22T05:00:00.000Z' };
        const draft = statusLineDraftOf(line, NOON, TBILISI);

        expect(draft).toMatchObject({ end: 'custom', customUntil: '2026-12-22T09:00' });
        expect(statusLineRequestOf(draft, NOON, TBILISI)).toEqual(line);
        expect(statusLineRequestOf({ ...draft, text: ' ', emoji: '🌴', end: 'never' }, NOON, TBILISI)).toEqual({
            emoji: '🌴',
            text: null,
            until: null,
        });
    });

    it('keeps an emoji set elsewhere among the choices', () => {
        expect(statusLineEmojis('')).toBe(STATUS_LINE_EMOJIS);
        expect(statusLineEmojis('🦊')[0]).toBe('🦊');
    });

    it('words a refused end', () => {
        const error = new ChatApiError({
            status: 409,
            code: 'CONFLICT',
            message: 'No',
            details: { reason: ChatStatusLineRefusal.TIME },
        });

        expect(describeStatusLineError(error, keyTranslate)).toBe('chat.status-line.problem.past');
    });
});
