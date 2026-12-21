import { ChatRefusal, ChatScheduledMessageStatus, ChatScheduleRefusal } from '@iveri/contracts/chat';
import { describe, expect, it } from 'vitest';

import { ChatApiError } from '../client/index.js';
import { keyTranslate } from '../testing/fixtures.js';

import {
    describeScheduleError,
    formatScheduledTime,
    fromDateTimeInput,
    instantOf,
    isFailedSchedule,
    scheduledCounts,
    scheduledFailureText,
    schedulePresets,
    scheduleTimeProblem,
    toDateTimeInput,
    wallClockOf,
} from './schedule.js';

const TBILISI = 'Asia/Tbilisi';
const BERLIN = 'Europe/Berlin';
/** Monday, 21 December 2026, 12:00 in Tbilisi (UTC+4). */
const NOON = new Date('2026-12-21T08:00:00.000Z');

describe('the clock in a zone', () => {
    it('reads and writes an instant as the zone shows it', () => {
        expect(wallClockOf(NOON, TBILISI)).toEqual({ year: 2026, month: 12, day: 21, hour: 12, minute: 0 });
        expect(instantOf({ year: 2026, month: 12, day: 21, hour: 12, minute: 0 }, TBILISI)).toEqual(NOON);
        expect(toDateTimeInput(NOON, TBILISI)).toBe('2026-12-21T12:00');
        expect(fromDateTimeInput('2026-12-21T12:00', TBILISI)).toEqual(NOON);
    });

    it('reads midnight as hour 0 and carries a day past the end of the month', () => {
        expect(wallClockOf(new Date('2026-12-31T20:00:00.000Z'), TBILISI)).toMatchObject({ day: 1, month: 1, hour: 0 });
        expect(instantOf({ year: 2026, month: 12, day: 32, hour: 9, minute: 0 }, TBILISI).toISOString()).toBe(
            '2027-01-01T05:00:00.000Z',
        );
    });

    it('keeps the hour a person chose across a clock change', () => {
        // Berlin leaves summer time on 25 October 2026: 9:00 is UTC+2 the day before and UTC+1 the day after.
        const at = (day: number): string =>
            instantOf({ year: 2026, month: 10, day, hour: 9, minute: 0 }, BERLIN).toISOString();
        expect(at(24)).toBe('2026-10-24T07:00:00.000Z');
        expect(at(26)).toBe('2026-10-26T08:00:00.000Z');
        // 2:30 on 28 March 2027 does not exist there; the nearest reading after the change stands in for it.
        const skipped = instantOf({ year: 2027, month: 3, day: 28, hour: 2, minute: 30 }, BERLIN);
        expect(wallClockOf(skipped, BERLIN)).toMatchObject({ day: 28, minute: 30 });
    });

    it('answers nothing for a field that is not a whole date and time yet', () => {
        expect(fromDateTimeInput('', TBILISI)).toBeNull();
        expect(fromDateTimeInput('2026-12-21', TBILISI)).toBeNull();
    });
});

describe('the times offered', () => {
    const offered = (now: string): string[] =>
        schedulePresets(new Date(now), TBILISI).map((preset) => `${preset.key} ${toDateTimeInput(preset.at, TBILISI)}`);

    it('are this evening, tomorrow morning and next Monday', () => {
        expect(offered(NOON.toISOString())).toEqual([
            'evening 2026-12-21T18:00',
            'tomorrow 2026-12-22T09:00',
            'monday 2026-12-28T09:00',
        ]);
    });

    it('leave out an evening less than an hour away', () => {
        expect(offered('2026-12-21T13:30:00.000Z')[0]).toBe('tomorrow 2026-12-22T09:00');
    });

    it('name Monday once when it is tomorrow', () => {
        expect(offered('2026-12-27T08:00:00.000Z')).toEqual(['evening 2026-12-27T18:00', 'tomorrow 2026-12-28T09:00']);
    });
});

describe('a time that cannot be chosen', () => {
    it('is none, one already past, or one over a year ahead', () => {
        expect(scheduleTimeProblem(null, NOON)).toBe('chat.schedule.problem.missing');
        expect(scheduleTimeProblem(NOON, NOON)).toBe('chat.schedule.problem.past');
        expect(scheduleTimeProblem(new Date('2028-01-01T00:00:00.000Z'), NOON)).toBe('chat.schedule.problem.too-far');
        expect(scheduleTimeProblem(new Date('2026-12-21T08:01:00.000Z'), NOON)).toBeNull();
    });
});

describe('when it goes out, in words', () => {
    const words = (iso: string): string =>
        formatScheduledTime(iso, keyTranslate, { locale: 'ru', timeZone: TBILISI, now: NOON });

    it('names today, tomorrow and yesterday', () => {
        expect(words('2026-12-21T14:00:00.000Z')).toContain('"day":"chat.day.today"');
        expect(words('2026-12-22T05:00:00.000Z')).toMatch(
            /^chat\.date\.day-at-time \{"day":"chat\.day\.tomorrow","time":"0?9:00"\}$/u,
        );
        expect(words('2026-12-20T05:00:00.000Z')).toContain('"day":"chat.day.yesterday"');
    });

    it('names the weekday this year and the year in another', () => {
        expect(words('2026-12-28T05:00:00.000Z')).toContain('chat.date.weekday-day-month');
        expect(words('2027-01-04T05:00:00.000Z')).toContain('chat.date.day-month-year');
    });
});

describe('what became of one', () => {
    it('counts nothing for a server that sends no counts', () => {
        expect(scheduledCounts({})).toEqual({ waiting: 0, failed: 0 });
        expect(scheduledCounts({ scheduled: null })).toEqual({ waiting: 0, failed: 0 });
        expect(scheduledCounts({ scheduled: { waitingCount: 2, failedCount: 1 } })).toEqual({ waiting: 2, failed: 1 });
    });

    it('says the rule that stopped it, or that the fault was ours', () => {
        expect(isFailedSchedule({ status: ChatScheduledMessageStatus.FAILED })).toBe(true);
        expect(scheduledFailureText({ refusal: ChatRefusal.BLOCKED }, keyTranslate)).toBe('chat.refusal.blocked');
        expect(scheduledFailureText({ refusal: null }, keyTranslate)).toBe('chat.schedule.failed-reason.unknown');
    });

    it('words its own two refusals and leaves the rest to the send rules', () => {
        const refused = (status: number, reason: string): ChatApiError =>
            ChatApiError.fromResponse(status, { error: { message: 'no', details: { reason } } });

        expect(describeScheduleError(refused(400, ChatScheduleRefusal.TIME), keyTranslate)).toBe(
            'chat.schedule.problem.past',
        );
        expect(describeScheduleError(refused(409, ChatScheduleRefusal.LIMIT), keyTranslate)).toBe(
            'chat.schedule.problem.limit {"max":20}',
        );
        expect(describeScheduleError(refused(403, ChatRefusal.ADMINS_ONLY), keyTranslate)).toBe(
            'chat.refusal.admins-only',
        );
    });
});
