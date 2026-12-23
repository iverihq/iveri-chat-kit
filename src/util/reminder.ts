import type { Nullable } from '@iveri/contracts';
import { CHAT_REMINDER_LIMIT, CHAT_REMINDER_MAX_DAYS, ChatReminderRefusal } from '@iveri/contracts/chat';
import type { ChatReminder } from '@iveri/contracts/chat';

import { isChatApiError } from '../client/index.js';
import type { ChatKitMessageKey, ChatTranslate } from '../i18n/index.js';

import { describeError, type ChatMessageText } from './refusal.js';
import { instantOf, wallClockOf } from './schedule.js';

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const MORNING_HOUR = 9;

export type ChatReminderPresetKey = 'soon' | 'hour' | 'three-hours' | 'tomorrow';

export interface ChatReminderPreset {
    key: ChatReminderPresetKey;
    labelKey: ChatKitMessageKey;
    at: Date;
}

/** The moments offered before anybody opens a calendar. */
export function reminderPresets(now: Date, timeZone?: string): ChatReminderPreset[] {
    const today = wallClockOf(now, timeZone);
    const inMinutes = (minutes: number): Date => new Date(now.getTime() + minutes * MINUTE_MS);

    return [
        { key: 'soon', labelKey: 'chat.reminder.preset.soon', at: inMinutes(20) },
        { key: 'hour', labelKey: 'chat.reminder.preset.hour', at: inMinutes(60) },
        { key: 'three-hours', labelKey: 'chat.reminder.preset.three-hours', at: inMinutes(180) },
        {
            key: 'tomorrow',
            labelKey: 'chat.schedule.preset.tomorrow',
            at: instantOf({ ...today, day: today.day + 1, hour: MORNING_HOUR, minute: 0 }, timeZone),
        },
    ];
}

/** Why I cannot be reminded then, by this device's clock, or null. `chat-api` decides by its own. */
export function reminderTimeProblem(at: Nullable<Date>, now: Date): Nullable<ChatKitMessageKey> {
    if (at === null || Number.isNaN(at.getTime())) return 'chat.schedule.problem.missing';
    if (at.getTime() <= now.getTime()) return 'chat.schedule.problem.past';
    if (at.getTime() > now.getTime() + CHAT_REMINDER_MAX_DAYS * DAY_MS) return 'chat.schedule.problem.too-far';

    return null;
}

/** Whether a reminder's time has come: `chat-api` said so, or this clock has passed it since the list was fetched. */
export function isReminderDue(reminder: Pick<ChatReminder, 'isDue' | 'remindAt'>, now: Date): boolean {
    return reminder.isDue || new Date(reminder.remindAt).getTime() <= now.getTime();
}

const REMINDER_REFUSAL_TEXT: Record<ChatReminderRefusal, ChatMessageText> = {
    [ChatReminderRefusal.TIME]: { key: 'chat.schedule.problem.past' },
    [ChatReminderRefusal.LIMIT]: { key: 'chat.reminder.limit', values: { max: CHAT_REMINDER_LIMIT } },
};

/** What to say when a reminder was refused: its own two refusals, or anything else a message is refused for. */
export function describeReminderError(error: unknown, t: ChatTranslate): string {
    const reason = isChatApiError(error) ? error.details?.reason : undefined;
    const text = Object.entries(REMINDER_REFUSAL_TEXT).find(([refusal]) => refusal === reason)?.[1];

    return text === undefined ? describeError(error, t) : t(text.key, text.values);
}
