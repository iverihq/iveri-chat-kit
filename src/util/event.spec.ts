import { ChatEventAnswer, ChatEventRefusal, ChatMessageKind } from '@iveri/contracts/chat';
import { describe, expect, it } from 'vitest';

import { ChatApiError } from '../client/index.js';
import { chatEvent, keyTranslate, message, uuid } from '../testing/fixtures.js';

import {
    applyMyAnswer,
    describeEventError,
    eventChangesOf,
    eventDraftOf,
    eventDraftProblem,
    eventRequestOf,
    eventState,
    isReminderTooLate,
    newEventDraft,
    quotedEvent,
    reminderText,
} from './event.js';
import { lastMessageExcerpt, systemNoticeText } from './excerpt.js';

const TBILISI = 'Asia/Tbilisi';
/** Monday, 21 December 2026, 12:00 in Tbilisi (UTC+4). */
const NOON = new Date('2026-12-21T08:00:00.000Z');

describe('an event', () => {
    it('is over from the minute it starts, and called off whatever the clock says', () => {
        expect(eventState({ startsAt: '2026-12-21T08:00:01.000Z', cancelledAt: null }, NOON)).toBe('upcoming');
        expect(eventState({ startsAt: '2026-12-21T08:00:00.000Z', cancelledAt: null }, NOON)).toBe('started');
        expect(eventState({ startsAt: '2027-01-01T08:00:00.000Z', cancelledAt: NOON.toISOString() }, NOON)).toBe(
            'cancelled',
        );
    });

    it('moves my answer between the counts, and takes it back', () => {
        const mine = chatEvent({ goingCount: 3, maybeCount: 1, myAnswer: ChatEventAnswer.GOING });

        expect(applyMyAnswer(mine, ChatEventAnswer.MAYBE)).toMatchObject({ goingCount: 2, maybeCount: 2 });
        expect(applyMyAnswer(mine, null)).toMatchObject({ goingCount: 2, maybeCount: 1, myAnswer: null });
        expect(applyMyAnswer(mine, ChatEventAnswer.GOING)).toMatchObject({ goingCount: 3, maybeCount: 1 });
    });

    it('starts tomorrow evening by the reader’s clock, and sends the instant', () => {
        const draft = { ...newEventDraft(NOON, TBILISI), title: '  Hike ', place: ' ', note: 'Bring water ' };

        expect(draft.startsAt).toBe('2026-12-22T19:00');
        expect(eventRequestOf(draft, TBILISI)).toEqual({
            title: 'Hike',
            startsAt: '2026-12-22T15:00:00.000Z',
            place: null,
            note: 'Bring water',
            remindMinutesBefore: 60,
        });
    });

    it('says what is wrong before it is sent', () => {
        const draft = { ...newEventDraft(NOON, TBILISI), title: 'Hike' };
        const problem = (change: Partial<typeof draft>): string | undefined =>
            eventDraftProblem({ ...draft, ...change }, NOON, TBILISI)?.key;

        expect(problem({})).toBeUndefined();
        expect(problem({ title: '  ' })).toBe('chat.event.problem.title');
        expect(problem({ startsAt: '' })).toBe('chat.schedule.problem.missing');
        expect(problem({ startsAt: '2026-12-21T12:00' })).toBe('chat.event.problem.past');
        expect(problem({ startsAt: '2028-01-01T12:00' })).toBe('chat.event.problem.too-far');
        expect(problem({ note: 'x'.repeat(501) })).toBe('chat.event.problem.note-too-long');
    });

    it('warns of a reminder whose moment has gone', () => {
        const draft = { ...newEventDraft(NOON, TBILISI), startsAt: '2026-12-21T12:30' };

        expect(isReminderTooLate(draft, NOON, TBILISI)).toBe(true);
        expect(isReminderTooLate({ ...draft, remindMinutesBefore: 15 }, NOON, TBILISI)).toBe(false);
        expect(isReminderTooLate({ ...draft, remindMinutesBefore: null }, NOON, TBILISI)).toBe(false);
    });

    it('sends only what changed, and never a start nobody touched', () => {
        // Made elsewhere with seconds the field cannot show: sending it back would tell everybody it moved.
        const event = chatEvent({ startsAt: '2026-12-22T15:00:30.000Z' });
        const draft = eventDraftOf('Hike', event, TBILISI);

        expect(eventChangesOf(draft, { title: 'Hike', event }, TBILISI)).toEqual({});
        expect(eventChangesOf({ ...draft, place: '' }, { title: 'Hike', event }, TBILISI)).toEqual({ place: null });
        expect(eventChangesOf({ ...draft, startsAt: '2026-12-22T20:00' }, { title: 'Hike', event }, TBILISI)).toEqual({
            startsAt: '2026-12-22T16:00:00.000Z',
        });
    });

    it('words a reminder in the largest whole unit', () => {
        expect(reminderText(null, keyTranslate)).toBe('chat.event.reminder.none');
        expect(reminderText(15, keyTranslate)).toBe('chat.event.reminder.minutes {"count":15}');
        expect(reminderText(180, keyTranslate)).toBe('chat.event.reminder.hours {"count":3}');
        expect(reminderText(1440, keyTranslate)).toBe('chat.event.reminder.days {"count":1}');
    });

    it('words each refusal of its own', () => {
        const refused = (reason: ChatEventRefusal): string =>
            describeEventError(
                new ChatApiError({ status: 409, code: 'CONFLICT', message: 'No', details: { reason } }),
                keyTranslate,
            );

        expect(refused(ChatEventRefusal.LIMIT)).toBe('chat.event.problem.limit {"max":20}');
        expect(refused(ChatEventRefusal.STARTED)).toBe('chat.event.problem.started');
        expect(refused(ChatEventRefusal.CANCELLED)).toBe('chat.event.problem.cancelled');
    });
});

describe('an event’s notice', () => {
    const time = { locale: 'ka', timeZone: TBILISI, now: NOON, hasLocaleData: true };
    const notice = (key: string, variables: Record<string, string>): string =>
        systemNoticeText(key, variables, keyTranslate, { time });

    it('says the start by the reader’s clock, never as the server wrote it', () => {
        const text = notice('chat.system.event-reminder', { startsAt: '2026-12-21T15:00:00.000Z' });

        expect(text).toContain('chat.day.today');
        expect(text).toContain('19:00');
        expect(text).not.toContain('2026-12-21T');
    });

    it('leads to the event it is about, by the title it has now', () => {
        const quote = {
            id: uuid(),
            seq: 4,
            senderName: 'Nino Beridze',
            senderIsErased: false,
            kind: ChatMessageKind.EVENT,
            excerpt: 'Hike',
            isDeleted: false,
        };

        expect(quotedEvent(message({ replyTo: quote }))).toEqual({ title: 'Hike', seq: 4 });
        expect(quotedEvent(message({ replyTo: { ...quote, isDeleted: true } }))).toBeNull();
        expect(quotedEvent(message({ replyTo: { ...quote, kind: ChatMessageKind.TEXT } }))).toBeNull();
        expect(quotedEvent(message())).toBeNull();
    });

    it('names an event on an inbox row', () => {
        const text = lastMessageExcerpt(
            {
                seq: 4,
                kind: ChatMessageKind.EVENT,
                excerpt: 'Hike',
                senderName: 'Nino Beridze',
                senderIsErased: false,
                isOwn: false,
                isDeleted: false,
                sentAt: NOON.toISOString(),
                systemKey: null,
                systemVariables: null,
            },
            keyTranslate,
            { isGroup: false, time },
        );

        expect(text).toBe('chat.preview.event {"title":"Hike"}');
    });
});
