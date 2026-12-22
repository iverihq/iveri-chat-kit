import type { Nullable } from '@iveri/contracts';
import {
    CHAT_EVENT_MAX_DAYS,
    CHAT_EVENT_NOTE_MAX_LENGTH,
    CHAT_EVENT_PLACE_MAX_LENGTH,
    CHAT_EVENT_TITLE_MAX_LENGTH,
    CHAT_EVENTS_PER_GROUP,
    ChatEventAnswer,
    ChatEventRefusal,
    ChatMessageKind,
} from '@iveri/contracts/chat';
import type { ChatEvent, ChatMessage, CreateChatEventRequest, UpdateChatEventRequest } from '@iveri/contracts/chat';

import { isChatApiError } from '../client/index.js';
import type { ChatKitMessageKey, ChatTranslate } from '../i18n/index.js';

import { describeError, type ChatMessageText } from './refusal.js';
import { fromDateTimeInput, instantOf, toDateTimeInput, wallClockOf } from './schedule.js';

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
/** Most things people arrange in a group are for an evening. */
const DEFAULT_HOUR = 19;
const DEFAULT_REMINDER_MINUTES = 60;

export type ChatEventState = 'upcoming' | 'started' | 'cancelled';

/**
 * Whether an event is still to come. Read from the clock as well as the answer: it starts while it is on screen, and
 * no frame says so.
 */
export function eventState(event: Pick<ChatEvent, 'startsAt' | 'cancelledAt'>, now: Date): ChatEventState {
    if (event.cancelledAt !== null) return 'cancelled';

    return new Date(event.startsAt).getTime() <= now.getTime() ? 'started' : 'upcoming';
}

export const EVENT_STATE_LABEL: Record<ChatEventState, ChatKitMessageKey> = {
    upcoming: 'chat.event.label',
    started: 'chat.event.started-label',
    cancelled: 'chat.event.cancelled-label',
};

export interface ChatEventAnswerOption {
    answer: ChatEventAnswer;
    labelKey: ChatKitMessageKey;
}

/** The three answers in the order they are offered. */
export const EVENT_ANSWERS: readonly ChatEventAnswerOption[] = [
    { answer: ChatEventAnswer.GOING, labelKey: 'chat.event.answer.going' },
    { answer: ChatEventAnswer.MAYBE, labelKey: 'chat.event.answer.maybe' },
    { answer: ChatEventAnswer.NOT_GOING, labelKey: 'chat.event.answer.not-going' },
];

/** How many people in the group gave this answer. */
export function eventAnswerCount(event: ChatEvent, answer: ChatEventAnswer): number {
    if (answer === ChatEventAnswer.GOING) return event.goingCount;

    return answer === ChatEventAnswer.MAYBE ? event.maybeCount : event.notGoingCount;
}

/** The event as it will read once my answer lands, drawn at once and put back if `chat-api` refuses. */
export function applyMyAnswer(event: ChatEvent, answer: Nullable<ChatEventAnswer>): ChatEvent {
    const count = (of: ChatEventAnswer): number =>
        eventAnswerCount(event, of) - (event.myAnswer === of ? 1 : 0) + (answer === of ? 1 : 0);

    return {
        ...event,
        myAnswer: answer,
        goingCount: count(ChatEventAnswer.GOING),
        maybeCount: count(ChatEventAnswer.MAYBE),
        notGoingCount: count(ChatEventAnswer.NOT_GOING),
    };
}

/** An event while it is being written. `startsAt` is a clock reading, as `<input type="datetime-local">` writes it. */
export interface ChatEventDraft {
    title: string;
    startsAt: string;
    place: string;
    note: string;
    remindMinutesBefore: Nullable<number>;
}

/** A new event: tomorrow evening, with a reminder an hour before. */
export function newEventDraft(now: Date, timeZone?: string): ChatEventDraft {
    const today = wallClockOf(now, timeZone);
    const start = instantOf({ ...today, day: today.day + 1, hour: DEFAULT_HOUR, minute: 0 }, timeZone);

    return {
        title: '',
        startsAt: toDateTimeInput(start, timeZone),
        place: '',
        note: '',
        remindMinutesBefore: DEFAULT_REMINDER_MINUTES,
    };
}

export function eventDraftOf(title: string, event: ChatEvent, timeZone?: string): ChatEventDraft {
    return {
        title,
        startsAt: toDateTimeInput(new Date(event.startsAt), timeZone),
        place: event.place ?? '',
        note: event.note ?? '',
        remindMinutesBefore: event.remindMinutesBefore,
    };
}

/** Why an event being written cannot be saved yet, by this device's clock, or null. `chat-api` decides by its own. */
export function eventDraftProblem(draft: ChatEventDraft, now: Date, timeZone?: string): Nullable<ChatMessageText> {
    if (draft.title.trim().length === 0) return { key: 'chat.event.problem.title' };
    if (draft.title.trim().length > CHAT_EVENT_TITLE_MAX_LENGTH) {
        return { key: 'chat.event.problem.title-too-long', values: { max: CHAT_EVENT_TITLE_MAX_LENGTH } };
    }
    if (draft.place.trim().length > CHAT_EVENT_PLACE_MAX_LENGTH) {
        return { key: 'chat.event.problem.place-too-long', values: { max: CHAT_EVENT_PLACE_MAX_LENGTH } };
    }
    if (draft.note.trim().length > CHAT_EVENT_NOTE_MAX_LENGTH) {
        return { key: 'chat.event.problem.note-too-long', values: { max: CHAT_EVENT_NOTE_MAX_LENGTH } };
    }
    const start = fromDateTimeInput(draft.startsAt, timeZone);
    if (start === null || Number.isNaN(start.getTime())) return { key: 'chat.schedule.problem.missing' };
    if (start.getTime() <= now.getTime()) return { key: 'chat.event.problem.past' };
    if (start.getTime() > now.getTime() + CHAT_EVENT_MAX_DAYS * DAY_MS) return { key: 'chat.event.problem.too-far' };

    return null;
}

/** Whether the reminder's moment is already gone, so none will come: said while writing, not found out later. */
export function isReminderTooLate(draft: ChatEventDraft, now: Date, timeZone?: string): boolean {
    const start = fromDateTimeInput(draft.startsAt, timeZone);
    if (start === null || draft.remindMinutesBefore === null || start.getTime() <= now.getTime()) return false;

    return start.getTime() - draft.remindMinutesBefore * MINUTE_MS <= now.getTime();
}

const textOrNull = (text: string): Nullable<string> => (text.trim().length === 0 ? null : text.trim());

/** What a finished draft sends. Call it only when `eventDraftProblem` found nothing. */
export function eventRequestOf(draft: ChatEventDraft, timeZone?: string): CreateChatEventRequest {
    const start = fromDateTimeInput(draft.startsAt, timeZone) ?? new Date(Number.NaN);

    return {
        title: draft.title.trim(),
        startsAt: start.toISOString(),
        place: textOrNull(draft.place),
        note: textOrNull(draft.note),
        remindMinutesBefore: draft.remindMinutesBefore,
    };
}

/**
 * Only what changed. The start above all: the field holds whole minutes, and sending it back untouched would move an
 * event made elsewhere with seconds in it, and tell everybody it moved.
 */
export function eventChangesOf(
    draft: ChatEventDraft,
    before: { title: string; event: ChatEvent },
    timeZone?: string,
): UpdateChatEventRequest {
    const wanted = eventRequestOf(draft, timeZone);
    const was = eventDraftOf(before.title, before.event, timeZone);

    return {
        ...(wanted.title === before.title ? {} : { title: wanted.title }),
        ...(draft.startsAt === was.startsAt ? {} : { startsAt: wanted.startsAt }),
        ...(wanted.place === before.event.place ? {} : { place: wanted.place }),
        ...(wanted.note === before.event.note ? {} : { note: wanted.note }),
        ...(wanted.remindMinutesBefore === before.event.remindMinutesBefore
            ? {}
            : { remindMinutesBefore: wanted.remindMinutesBefore }),
    };
}

/** "1 hour before", in the namespace's own plurals. */
export function reminderText(minutes: Nullable<number>, t: ChatTranslate): string {
    if (minutes === null) return t('chat.event.reminder.none');
    if (minutes % 1440 === 0) return t('chat.event.reminder.days', { count: minutes / 1440 });
    if (minutes % 60 === 0) return t('chat.event.reminder.hours', { count: minutes / 60 });

    return t('chat.event.reminder.minutes', { count: minutes });
}

const EVENT_REFUSAL_TEXT: Record<ChatEventRefusal, ChatMessageText> = {
    [ChatEventRefusal.TIME]: { key: 'chat.event.problem.past' },
    [ChatEventRefusal.LIMIT]: { key: 'chat.event.problem.limit', values: { max: CHAT_EVENTS_PER_GROUP } },
    [ChatEventRefusal.STARTED]: { key: 'chat.event.problem.started' },
    [ChatEventRefusal.CANCELLED]: { key: 'chat.event.problem.cancelled' },
};

/** What to say when an event was refused: its own four refusals, or anything a send is refused for. */
export function describeEventError(error: unknown, t: ChatTranslate): string {
    const reason = isChatApiError(error) ? error.details?.reason : undefined;
    const text = Object.entries(EVENT_REFUSAL_TEXT).find(([refusal]) => refusal === reason)?.[1];

    return text === undefined ? describeError(error, t) : t(text.key, text.values);
}

/** The event a notice is about, by the title it has now, or null for any other notice and for an event since deleted. */
export function quotedEvent(notice: Pick<ChatMessage, 'replyTo'>): Nullable<{ title: string; seq: number }> {
    const quote = notice.replyTo;
    if (quote === null || quote.isDeleted || quote.kind !== ChatMessageKind.EVENT || quote.excerpt === null)
        return null;

    return { title: quote.excerpt, seq: quote.seq };
}
