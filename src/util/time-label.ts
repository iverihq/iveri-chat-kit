import type { ChatTranslate } from '../i18n/index.js';

import { calendarDay, calendarDaysBetween } from './calendar.js';
import { isGeorgian } from './format-number.js';

/**
 * Every date and time the kit shows, formatted with `Intl` in **the locale the app passed in** and
 * never the browser's. A panel set to Georgian on an English machine would otherwise render half of
 * every sentence in each language, which is exactly the defect `unibox-web` once shipped.
 */
export interface TimeLabelOptions {
    locale: string;
    /** The reader's time zone; the device's when absent. */
    timeZone?: string;
    /** "Now", passed in so a label is a pure function of its inputs. */
    now?: Date;
    /**
     * Whether this browser has the locale's date data. Detected when absent; a spec sets it. Georgian is taken not to
     * have it anywhere: Chrome answers in English or with `M12 27`, and every browser should write the same.
     */
    hasLocaleData?: boolean;
}

const WEEK_DAYS = 7;
const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
const MONTH_KEYS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'] as const;
const support = new Map<string, boolean>();

type DateShape = 'weekday' | 'weekday-day-month' | 'day-month' | 'day-month-year';

/** Whether `Intl` really formats dates in this locale here, rather than quietly falling back to another. */
export function hasDateDataFor(locale: string): boolean {
    let known = support.get(locale);
    if (known === undefined) {
        const language = locale.split('-')[0].toLowerCase();
        known = Intl.DateTimeFormat.supportedLocalesOf([locale]).some((supported) =>
            supported.toLowerCase().startsWith(language),
        );
        support.set(locale, known);
    }

    return known;
}

function usesOwnNames(options: TimeLabelOptions): boolean {
    return !(options.hasLocaleData ?? (!isGeorgian(options.locale) && hasDateDataFor(options.locale)));
}

/**
 * A date in words from the namespace, for a browser with no date data for the locale. The calendar parts
 * come from `calendarDay`, which formats in a locale every runtime has.
 */
function ownDate(moment: Date, t: ChatTranslate, options: TimeLabelOptions, shape: DateShape): string {
    const [year, monthNumber, day] = calendarDay(moment, options.timeZone).split('-').map(Number);
    const weekday = t(`chat.date.weekday.${WEEKDAY_KEYS[new Date(Date.UTC(year, monthNumber - 1, day)).getUTCDay()]}`);
    const month = t(`chat.date.month.${MONTH_KEYS[monthNumber - 1]}`);

    if (shape === 'weekday') return weekday;
    if (shape === 'weekday-day-month') return t('chat.date.weekday-day-month', { weekday, day, month });
    if (shape === 'day-month') return t('chat.date.day-month', { day, month });

    return t('chat.date.day-month-year', { day, month, year: String(year) });
}

/**
 * A calendar date (`YYYY-MM-DD`) a product sent in a notice, in the reader's words: "Thursday, 26 November",
 * "четверг, 26 ноября". From the namespace's own words, never `Intl`, so it reads the same in a browser with no
 * Georgian date data, and with no time zone, because the product already said which day it means (a gym's session
 * is on the day the gym's own clock says). Anything that is not a real date comes back as written.
 */
export function calendarDateWords(date: string, t: ChatTranslate): string {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(date);
    if (match === null) return date;

    const [year, monthNumber, day] = match.slice(1).map(Number);
    const moment = new Date(Date.UTC(year, monthNumber - 1, day));
    if (moment.getUTCFullYear() !== year || moment.getUTCMonth() !== monthNumber - 1 || moment.getUTCDate() !== day) {
        return date;
    }

    return t('chat.date.weekday-day-month', {
        weekday: t(`chat.date.weekday.${WEEKDAY_KEYS[moment.getUTCDay()]}`),
        day,
        month: t(`chat.date.month.${MONTH_KEYS[monthNumber - 1]}`),
    });
}

/** A day in another year than this one, in the namespace's own words: "8 November 2025". */
export function formatDateWithYear(moment: Date, t: ChatTranslate, options: TimeLabelOptions): string {
    return ownDate(moment, t, options, 'day-month-year');
}

/**
 * The time a message was sent, in the locale's own clock: `14:05`, or `2:05 PM` in English. Without the
 * locale's data it is a 24-hour clock, which Georgian and Russian both use, rather than English's.
 */
export function formatMessageTime(iso: string, options: TimeLabelOptions): string {
    const locale = usesOwnNames(options) ? 'en-GB' : options.locale;

    return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone: options.timeZone }).format(
        new Date(iso),
    );
}

/** A day separator: "Today", "Yesterday", a weekday this week, and a date before that. */
export function formatDayLabel(iso: string, t: ChatTranslate, options: TimeLabelOptions): string {
    const moment = new Date(iso);
    const now = options.now ?? new Date();
    const days = calendarDaysBetween(moment, now, options.timeZone);

    if (days === 0) return t('chat.day.today');
    if (days === 1) return t('chat.day.yesterday');

    const sameYear =
        calendarDay(moment, options.timeZone).slice(0, 4) === calendarDay(now, options.timeZone).slice(0, 4);
    if (usesOwnNames(options)) {
        const shape = days > 1 && days < WEEK_DAYS ? 'weekday-day-month' : sameYear ? 'day-month' : 'day-month-year';

        return ownDate(moment, t, options, shape);
    }
    const format: Intl.DateTimeFormatOptions =
        days > 1 && days < WEEK_DAYS
            ? { weekday: 'long', day: 'numeric', month: 'long' }
            : { day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) };

    return new Intl.DateTimeFormat(options.locale, { ...format, timeZone: options.timeZone }).format(moment);
}

/** The time on an inbox row: a clock today, "Yesterday", a short weekday this week, a short date after. */
export function formatInboxTime(iso: string, t: ChatTranslate, options: TimeLabelOptions): string {
    const moment = new Date(iso);
    const now = options.now ?? new Date();
    const days = calendarDaysBetween(moment, now, options.timeZone);

    if (days <= 0) return formatMessageTime(iso, options);
    if (days === 1) return t('chat.day.yesterday');

    const sameYear =
        calendarDay(moment, options.timeZone).slice(0, 4) === calendarDay(now, options.timeZone).slice(0, 4);
    if (usesOwnNames(options)) {
        return ownDate(moment, t, options, days < WEEK_DAYS ? 'weekday' : sameYear ? 'day-month' : 'day-month-year');
    }
    const format: Intl.DateTimeFormatOptions =
        days < WEEK_DAYS
            ? { weekday: 'short' }
            : { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) };

    return new Intl.DateTimeFormat(options.locale, { ...format, timeZone: options.timeZone }).format(moment);
}

/**
 * "Last active 5 minutes ago". A time rather than an online dot, because a dot is wrong whenever a
 * phone is in a pocket and a time is honest (the messenger plan, "Presence").
 *
 * The minutes, hours and days are the namespace's own plurals rather than `Intl.RelativeTimeFormat`: a
 * browser built with reduced ICU has no Georgian relative-time data and answers in English, which would
 * put "4 minutes ago" into a Georgian sentence. Only a date older than a week comes from `Intl`.
 */
export function formatLastActive(iso: string, t: ChatTranslate, options: TimeLabelOptions): string {
    const now = options.now ?? new Date();
    const seconds = Math.max(0, (now.getTime() - new Date(iso).getTime()) / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = calendarDaysBetween(new Date(iso), now, options.timeZone);

    if (minutes < 1) return t('chat.presence.just-now');
    if (minutes < 60) return t('chat.presence.minutes', { count: minutes });
    if (hours < 24 && days === 0) return t('chat.presence.hours', { count: hours });
    if (days <= 1) return t('chat.presence.yesterday');
    if (days < WEEK_DAYS) return t('chat.presence.days', { count: days });

    const when = usesOwnNames(options)
        ? ownDate(new Date(iso), t, options, 'day-month')
        : new Intl.DateTimeFormat(options.locale, { day: 'numeric', month: 'long', timeZone: options.timeZone }).format(
              new Date(iso),
          );

    return t('chat.presence.last-active', { when });
}

/** A voice note's length as `m:ss`. Digits and a colon read the same in all three languages. */
export function formatDuration(milliseconds: number): string {
    const total = Math.max(0, Math.round(milliseconds / 1000));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;

    return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
