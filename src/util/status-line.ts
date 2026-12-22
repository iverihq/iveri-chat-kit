import type { Maybe, Nullable } from '@iveri/contracts';
import {
    CHAT_STATUS_LINE_MAX_DAYS,
    CHAT_STATUS_LINE_MAX_LENGTH,
    ChatStatusLineRefusal,
    type ChatStatusLine,
    type SetChatStatusLineRequest,
} from '@iveri/contracts/chat';

import { isChatApiError } from '../client/index.js';
import type { ChatKitMessageKey, ChatTranslate } from '../i18n/index.js';

import { describeError, type ChatMessageText } from './refusal.js';
import { formatScheduledTime, fromDateTimeInput, instantOf, toDateTimeInput, wallClockOf } from './schedule.js';
import type { TimeLabelOptions } from './time-label.js';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/** Stands where only an emoji fits, for a status line written without one. */
export const STATUS_LINE_FALLBACK_EMOJI = '💬';

/** The status line still in force, or null. It runs out while it is on screen, and no frame says so. */
export function activeStatusLine(line: Maybe<ChatStatusLine>, now: Date): Nullable<ChatStatusLine> {
    if (line === null || line === undefined) return null;
    if (line.until !== null && new Date(line.until).getTime() <= now.getTime()) return null;

    return line;
}

/** "🌴 On holiday", as its author wrote it. */
export function statusLineText(line: Pick<ChatStatusLine, 'emoji' | 'text'>): string {
    return [line.emoji, line.text].filter((part) => part !== null && part.length > 0).join(' ');
}

/** "Until Monday, 28 December, 09:00", or null for one that stays until it is taken away. */
export function statusLineUntil(
    line: Pick<ChatStatusLine, 'until'>,
    t: ChatTranslate,
    options: TimeLabelOptions,
): Nullable<string> {
    return line.until === null
        ? null
        : t('chat.status-line.until', { when: formatScheduledTime(line.until, t, options) });
}

export type ChatStatusLineEnd = 'never' | 'hour' | 'four-hours' | 'today' | 'week' | 'custom';

export const STATUS_LINE_ENDS: readonly { end: ChatStatusLineEnd; labelKey: ChatKitMessageKey }[] = [
    { end: 'never', labelKey: 'chat.status-line.end.never' },
    { end: 'hour', labelKey: 'chat.status-line.end.hour' },
    { end: 'four-hours', labelKey: 'chat.status-line.end.four-hours' },
    { end: 'today', labelKey: 'chat.status-line.end.today' },
    { end: 'week', labelKey: 'chat.status-line.end.week' },
    { end: 'custom', labelKey: 'chat.status-line.end.custom' },
];

/** A likely status in one press: its emoji, its words in the reader's language, and how long it usually lasts. */
export interface ChatStatusLinePreset {
    emoji: string;
    textKey: ChatKitMessageKey;
    end: ChatStatusLineEnd;
}

export const STATUS_LINE_PRESETS: readonly ChatStatusLinePreset[] = [
    { emoji: '📅', textKey: 'chat.status-line.preset.meeting', end: 'hour' },
    { emoji: '🚗', textKey: 'chat.status-line.preset.driving', end: 'hour' },
    { emoji: '🤒', textKey: 'chat.status-line.preset.sick', end: 'today' },
    { emoji: '🌴', textKey: 'chat.status-line.preset.holiday', end: 'week' },
];

/** Offered beside the words. One set elsewhere that is not among them is kept and offered too (`statusLineEmojis`). */
export const STATUS_LINE_EMOJIS: readonly string[] = ['💬', '📅', '🚗', '🤒', '🌴', '🏠', '☕', '🎧', '✈️', '🎉'];

export function statusLineEmojis(chosen: string): readonly string[] {
    return chosen.length === 0 || STATUS_LINE_EMOJIS.includes(chosen)
        ? STATUS_LINE_EMOJIS
        : [chosen, ...STATUS_LINE_EMOJIS];
}

/** A status line while it is being written. `customUntil` is a clock reading, read only when `end` is `custom`. */
export interface ChatStatusLineDraft {
    emoji: string;
    text: string;
    end: ChatStatusLineEnd;
    customUntil: string;
}

/** Starts from the one I have, its end as a time of its own, or from nothing. */
export function statusLineDraftOf(line: Nullable<ChatStatusLine>, now: Date, timeZone?: string): ChatStatusLineDraft {
    const until = line?.until ?? null;

    return {
        emoji: line?.emoji ?? '',
        text: line?.text ?? '',
        end: until === null ? 'never' : 'custom',
        customUntil: toDateTimeInput(until === null ? endOfDays(now, 1, timeZone) : new Date(until), timeZone),
    };
}

/** Midnight at the end of the day this many days from today. */
function endOfDays(now: Date, days: number, timeZone?: string): Date {
    const today = wallClockOf(now, timeZone);

    return instantOf({ ...today, day: today.day + days + 1, hour: 0, minute: 0 }, timeZone);
}

/** When the draft's status line ends: null for never, and for a time of one's own that is not whole yet. */
export function statusLineEnd(draft: ChatStatusLineDraft, now: Date, timeZone?: string): Nullable<Date> {
    if (draft.end === 'hour') return new Date(now.getTime() + HOUR_MS);
    if (draft.end === 'four-hours') return new Date(now.getTime() + 4 * HOUR_MS);
    if (draft.end === 'today') return endOfDays(now, 0, timeZone);
    if (draft.end === 'week') {
        // The week ends with Sunday, as it does on a Georgian or a Russian calendar.
        const today = wallClockOf(now, timeZone);
        const weekday = new Date(Date.UTC(today.year, today.month - 1, today.day)).getUTCDay();

        return endOfDays(now, (7 - weekday) % 7, timeZone);
    }

    return draft.end === 'custom' ? fromDateTimeInput(draft.customUntil, timeZone) : null;
}

/** Why it cannot be saved yet, by this device's clock, or null. */
export function statusLineProblem(draft: ChatStatusLineDraft, now: Date, timeZone?: string): Nullable<ChatMessageText> {
    if (draft.text.trim().length === 0 && draft.emoji.length === 0) return { key: 'chat.status-line.problem.empty' };
    if (draft.text.trim().length > CHAT_STATUS_LINE_MAX_LENGTH) {
        return { key: 'chat.status-line.problem.too-long', values: { max: CHAT_STATUS_LINE_MAX_LENGTH } };
    }
    if (draft.end === 'never') return null;
    const end = statusLineEnd(draft, now, timeZone);
    if (end === null || Number.isNaN(end.getTime())) return { key: 'chat.schedule.problem.missing' };
    if (end.getTime() <= now.getTime()) return { key: 'chat.status-line.problem.past' };
    if (end.getTime() > now.getTime() + CHAT_STATUS_LINE_MAX_DAYS * DAY_MS) {
        return { key: 'chat.status-line.problem.too-far' };
    }

    return null;
}

export function statusLineRequestOf(
    draft: ChatStatusLineDraft,
    now: Date,
    timeZone?: string,
): SetChatStatusLineRequest {
    const text = draft.text.trim();

    return {
        emoji: draft.emoji.length === 0 ? null : draft.emoji,
        text: text.length === 0 ? null : text,
        until: statusLineEnd(draft, now, timeZone)?.toISOString() ?? null,
    };
}

/** What to say when a status line was refused. */
export function describeStatusLineError(error: unknown, t: ChatTranslate): string {
    const isTime = isChatApiError(error) && error.details?.reason === ChatStatusLineRefusal.TIME;

    return isTime ? t('chat.status-line.problem.past') : describeError(error, t);
}
