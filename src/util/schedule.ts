import type { IsoDateTime, Maybe, Nullable } from '@iveri/contracts';
import {
    CHAT_SCHEDULED_MESSAGE_MAX_DAYS,
    CHAT_SCHEDULED_MESSAGES_PER_CONVERSATION,
    ChatScheduledMessageStatus,
    ChatScheduleRefusal,
} from '@iveri/contracts/chat';
import type { ChatConversationSummary, ChatScheduledMessage } from '@iveri/contracts/chat';

import { isChatApiError } from '../client/index.js';
import type { ChatKitMessageKey, ChatTranslate } from '../i18n/index.js';

import { calendarDay, calendarDaysBetween } from './calendar.js';
import { describeError, describeRefusal, type ChatMessageText } from './refusal.js';
import { calendarDateWords, formatDateWithYear, formatMessageTime, type TimeLabelOptions } from './time-label.js';

const DAY_MS = 86_400_000;

/** A clock reading, with no zone of its own: what a person picks, and what a clock on the wall shows. */
export interface ChatWallClock {
    year: number;
    /** 1 to 12. */
    month: number;
    day: number;
    hour: number;
    minute: number;
}

/** What a clock in the zone (the device's when absent) shows at this instant. */
export function wallClockOf(moment: Date, timeZone?: string): ChatWallClock {
    // `en-CA` and `h23` only for their numeric order; nobody reads this.
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    }).formatToParts(moment);
    const read = (type: Intl.DateTimeFormatPartTypes): number =>
        Number(parts.find((part) => part.type === type)?.value ?? 0);

    return {
        year: read('year'),
        month: read('month'),
        day: read('day'),
        // Some engines write midnight as 24 whatever `h23` says.
        hour: read('hour') % 24,
        minute: read('minute'),
    };
}

/**
 * The instant at which a clock in the zone shows this. Days and hours past their end carry over (day 32 is the next
 * month's), so "tomorrow" is the day plus one. A reading a clock change skips lands just after the change.
 */
export function instantOf(clock: ChatWallClock, timeZone?: string): Date {
    const wanted = Date.UTC(clock.year, clock.month - 1, clock.day, clock.hour, clock.minute);
    let instant = wanted;

    // The zone's offset depends on the instant being looked for: the second pass settles it across a clock change.
    for (let pass = 0; pass < 2; pass += 1) {
        const shown = wallClockOf(new Date(instant), timeZone);
        const reading = Date.UTC(shown.year, shown.month - 1, shown.day, shown.hour, shown.minute);
        instant += wanted - reading;
    }

    return new Date(instant);
}

export type ChatSchedulePresetKey = 'evening' | 'tomorrow' | 'monday';

export interface ChatSchedulePreset {
    key: ChatSchedulePresetKey;
    labelKey: ChatKitMessageKey;
    at: Date;
}

const EVENING_HOUR = 18;
const MORNING_HOUR = 9;
/** An evening offered minutes before it comes is no "later". */
const EVENING_MARGIN_MS = 60 * 60_000;

/**
 * The times offered before anybody opens a calendar: this evening at 18:00 while that is at least an hour away,
 * tomorrow at 9:00, and Monday at 9:00 unless that is tomorrow.
 */
export function schedulePresets(now: Date, timeZone?: string): ChatSchedulePreset[] {
    const today = wallClockOf(now, timeZone);
    const at = (days: number, hour: number): Date =>
        instantOf({ ...today, day: today.day + days, hour, minute: 0 }, timeZone);
    const weekday = new Date(Date.UTC(today.year, today.month - 1, today.day)).getUTCDay();
    const daysToMonday = (8 - weekday) % 7 || 7;
    const evening = at(0, EVENING_HOUR);

    return [
        ...(evening.getTime() - now.getTime() >= EVENING_MARGIN_MS
            ? [{ key: 'evening' as const, labelKey: 'chat.schedule.preset.evening' as const, at: evening }]
            : []),
        { key: 'tomorrow', labelKey: 'chat.schedule.preset.tomorrow', at: at(1, MORNING_HOUR) },
        ...(daysToMonday === 1
            ? []
            : [
                  {
                      key: 'monday' as const,
                      labelKey: 'chat.schedule.preset.monday' as const,
                      at: at(daysToMonday, MORNING_HOUR),
                  },
              ]),
    ];
}

/** Why this time cannot be chosen, by this device's clock, or null. `chat-api` decides by its own. */
export function scheduleTimeProblem(at: Maybe<Date>, now: Date): Nullable<ChatKitMessageKey> {
    if (at === null || at === undefined || Number.isNaN(at.getTime())) return 'chat.schedule.problem.missing';
    if (at.getTime() <= now.getTime()) return 'chat.schedule.problem.past';
    if (at.getTime() > now.getTime() + CHAT_SCHEDULED_MESSAGE_MAX_DAYS * DAY_MS) return 'chat.schedule.problem.too-far';

    return null;
}

const pad = (value: number, length = 2): string => String(value).padStart(length, '0');

/** An instant as `<input type="datetime-local">` writes it. */
export function toDateTimeInput(moment: Date, timeZone?: string): string {
    const clock = wallClockOf(moment, timeZone);

    return `${pad(clock.year, 4)}-${pad(clock.month)}-${pad(clock.day)}T${pad(clock.hour)}:${pad(clock.minute)}`;
}

/** What somebody typed into `<input type="datetime-local">`, or null while it is not a whole date and time. */
export function fromDateTimeInput(value: string, timeZone?: string): Nullable<Date> {
    const match = /^(\d{4,6})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/u.exec(value);
    if (match === null) return null;
    const [year, month, day, hour, minute] = match.slice(1).map(Number);

    return instantOf({ year, month, day, hour, minute }, timeZone);
}

/**
 * When a message goes out, whole: "Today, 18:00", "Tomorrow, 09:00", "Monday, 28 December, 09:00", with the year when
 * it is another one. The day is in the kit's own words, never `Intl`'s, so it reads the same in every browser.
 */
export function formatScheduledTime(iso: IsoDateTime, t: ChatTranslate, options: TimeLabelOptions): string {
    const moment = new Date(iso);
    const now = options.now ?? new Date();
    const days = calendarDaysBetween(now, moment, options.timeZone);
    const day = calendarDay(moment, options.timeZone);
    const isThisYear = day.slice(0, 4) === calendarDay(now, options.timeZone).slice(0, 4);
    const dayWords =
        days === 0
            ? t('chat.day.today')
            : days === 1
              ? t('chat.day.tomorrow')
              : days === -1
                ? t('chat.day.yesterday')
                : isThisYear
                  ? calendarDateWords(day, t)
                  : formatDateWithYear(moment, t, options);

    return t('chat.date.day-at-time', { day: dayWords, time: formatMessageTime(iso, options) });
}

/** How many of my scheduled messages here wait and could not go out. Nothing from a `chat-api` that sends no field. */
export function scheduledCounts(conversation: Pick<ChatConversationSummary, 'scheduled'>): {
    waiting: number;
    failed: number;
} {
    return {
        waiting: conversation.scheduled?.waitingCount ?? 0,
        failed: conversation.scheduled?.failedCount ?? 0,
    };
}

export function isFailedSchedule(message: Pick<ChatScheduledMessage, 'status'>): boolean {
    return message.status === ChatScheduledMessageStatus.FAILED;
}

/** Why a scheduled message did not go out: the rule that stopped it, or that the fault was ours. */
export function scheduledFailureText(message: Pick<ChatScheduledMessage, 'refusal'>, t: ChatTranslate): string {
    return message.refusal === null ? t('chat.schedule.failed-reason.unknown') : describeRefusal(message.refusal, t);
}

const SCHEDULE_REFUSAL_TEXT: Record<ChatScheduleRefusal, ChatMessageText> = {
    [ChatScheduleRefusal.TIME]: { key: 'chat.schedule.problem.past' },
    [ChatScheduleRefusal.LIMIT]: {
        key: 'chat.schedule.problem.limit',
        values: { max: CHAT_SCHEDULED_MESSAGES_PER_CONVERSATION },
    },
};

/** What to say when scheduling was refused: its own two refusals, or anything a send is refused for. */
export function describeScheduleError(error: unknown, t: ChatTranslate): string {
    const reason = isChatApiError(error) ? error.details?.reason : undefined;
    const text = Object.entries(SCHEDULE_REFUSAL_TEXT).find(([refusal]) => refusal === reason)?.[1];

    return text === undefined ? describeError(error, t) : t(text.key, text.values);
}
