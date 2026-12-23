import { ChatReminderRefusal } from '@iveri/contracts/chat';
import { describe, expect, it } from 'vitest';

import { ChatApiError } from '../client/index.js';
import { keyTranslate } from '../testing/fixtures.js';

import { describeReminderError, isReminderDue, reminderPresets, reminderTimeProblem } from './reminder.js';
import { toDateTimeInput } from './schedule.js';

const TBILISI = 'Asia/Tbilisi';
/** 23:50 in Tbilisi on the last day of the year. */
const LATE = new Date('2026-12-31T19:50:00.000Z');

describe('the moments offered', () => {
    it('are counted from now, and tomorrow is nine in the morning on my clock', () => {
        expect(
            reminderPresets(LATE, TBILISI).map((preset) => `${preset.key} ${toDateTimeInput(preset.at, TBILISI)}`),
        ).toEqual([
            'soon 2027-01-01T00:10',
            'hour 2027-01-01T00:50',
            'three-hours 2027-01-01T02:50',
            'tomorrow 2027-01-01T09:00',
        ]);
    });

    it('can each be chosen', () => {
        for (const preset of reminderPresets(LATE, TBILISI)) expect(reminderTimeProblem(preset.at, LATE)).toBeNull();
    });
});

describe('a time of my own', () => {
    it('is ahead, and within a year', () => {
        const inDays = (days: number): Date => new Date(LATE.getTime() + days * 86_400_000);
        expect(reminderTimeProblem(null, LATE)).toBe('chat.schedule.problem.missing');
        expect(reminderTimeProblem(LATE, LATE)).toBe('chat.schedule.problem.past');
        expect(reminderTimeProblem(inDays(365), LATE)).toBeNull();
        expect(reminderTimeProblem(inDays(366), LATE)).toBe('chat.schedule.problem.too-far');
    });
});

it('is due once the server says so, or this clock has passed it', () => {
    const remindAt = LATE.toISOString();
    expect(isReminderDue({ remindAt, isDue: false }, new Date(LATE.getTime() - 1))).toBe(false);
    expect(isReminderDue({ remindAt, isDue: false }, LATE)).toBe(true);
    expect(isReminderDue({ remindAt, isDue: true }, new Date(LATE.getTime() - 1))).toBe(true);
});

it('words both refusals, and leaves the rest to every message’s', () => {
    const refused = (reason: string): string =>
        describeReminderError(
            new ChatApiError({ status: 409, code: 'CONFLICT', message: 'No', details: { reason } }),
            keyTranslate,
        );
    expect(refused(ChatReminderRefusal.TIME)).toContain('chat.schedule.problem.past');
    expect(refused(ChatReminderRefusal.LIMIT)).toContain('chat.reminder.limit');
    expect(refused('something-else')).not.toContain('chat.reminder');
});
