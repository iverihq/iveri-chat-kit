import type { Maybe, Nullable, UUID } from '@iveri/contracts';
import { ChatMessageKind } from '@iveri/contracts/chat';
import type { ChatLastMessagePreview, ChatMessage, ChatReplyPreview, ChatStarredMessage } from '@iveri/contracts/chat';

import type { ChatTranslate } from '../i18n/index.js';

import { senderNameOf } from './people.js';
import { formatScheduledTime } from './schedule.js';
import { calendarDateWords, type TimeLabelOptions } from './time-label.js';

/** Who reads a notice, and by which clock. */
export interface ChatNoticeReader {
    myUserId?: Maybe<UUID>;
    /** How a moment in a notice is written. Absent, a 24-hour clock in the device's zone. */
    time?: TimeLabelOptions;
}

/**
 * A system notice in words.
 *
 * A notice is a translation key and variables, never free text, because a product's server posts it
 * and a person reads it in their own language. A key this version of the kit does not have (a newer
 * `chat-api`, a product's notice nobody added to `chat-kit` yet) comes back from `translate` as the
 * key itself, which would put a raw key on somebody's screen; it is replaced by a
 * neutral sentence instead, which is less informative and never wrong.
 */
export function systemNoticeText(
    key: string,
    variables: Nullable<Record<string, string>>,
    t: ChatTranslate,
    { myUserId, time }: ChatNoticeReader = {},
): string {
    if (isMyUnansweredCall(key, variables, myUserId)) {
        return t('chat.calls.line.not-answered', { kind: variables?.kind ?? '' });
    }

    const text = t(key, readableVariables(variables, t, time));

    // An unresolved `{actor}` means the variables were not sent (an inbox preview carries none): the words
    // would be a pattern with holes in it, so the neutral notice is shown instead.
    return text === key || /\{[A-Za-z]/u.test(text) ? t('chat.system.unknown') : text;
}

/** The call notices whose words are the other person's view of a call nobody took. */
const UNANSWERED_CALL_NOTICES: ReadonlySet<string> = new Set(['chat.system.call-missed', 'chat.system.call-declined']);

/**
 * Whether this notice is about my own call that nobody took. `chat-api` writes one notice for both people, worded
 * for whoever was rung ("Missed video call from Nino"); read by Nino it named her as having missed her own call.
 * The notice names the caller by id (`callerId`, since chat-api 2026-11-21), and the caller reads it as the Calls
 * list does: not answered. A notice from before carries no id and reads as it always did.
 */
function isMyUnansweredCall(
    key: string,
    variables: Nullable<Record<string, string>>,
    myUserId: Maybe<UUID> | undefined,
): boolean {
    if (!UNANSWERED_CALL_NOTICES.has(key) || variables === null || myUserId === null || myUserId === undefined) {
        return false;
    }

    return typeof variables.callerId === 'string' && variables.callerId.toLowerCase() === myUserId.toLowerCase();
}

/**
 * The variables of `chat-api`'s own notices that name a person. Since chat-api 2026-12-02 each comes with
 * `<variable>Id` beside it, and the server sends the person's name as it is when the notice is read: a rename shows,
 * and a member who deleted their account comes as an empty name with `<variable>IsErased: 'true'` beside it.
 */
const NOTICE_PERSON_VARIABLES = ['actor', 'name', 'caller'] as const;

/**
 * A notice's variables as the reader reads them. A `date` is a calendar date (`YYYY-MM-DD`) the product sends
 * rather than words, because its server does not know the reader's language: Gym's personal-session notices
 * carry the session's day this way. It is written out here ("Thursday, 26 November"). A person the server marks
 * erased reads as a deleted account in the reader's language, as everywhere else they appear: the flag, never an
 * empty name, decides. A `startsAt` is the instant an event starts, written by the reader's own clock. Every other variable is the product's text and shown as written.
 */
function readableVariables(
    variables: Nullable<Record<string, string>>,
    t: ChatTranslate,
    time: TimeLabelOptions = { locale: 'en-GB' },
): Record<string, string> | undefined {
    if (variables === null) return undefined;

    let readable = variables;

    for (const variable of NOTICE_PERSON_VARIABLES) {
        if (variables[`${variable}IsErased`] === 'true') {
            readable = { ...readable, [variable]: t('chat.person.deleted-account') };
        }
    }

    if (typeof variables.startsAt === 'string' && !Number.isNaN(Date.parse(variables.startsAt))) {
        readable = { ...readable, startsAt: formatScheduledTime(variables.startsAt, t, time) };
    }

    if (typeof variables.date !== 'string') return readable;

    return { ...readable, date: calendarDateWords(variables.date, t) };
}

/** What a message is, in one word, when it has no text of its own to show. */
function kindLabel(kind: ChatMessageKind, t: ChatTranslate): Nullable<string> {
    if (kind === ChatMessageKind.PHOTO) return t('chat.preview.photo');
    if (kind === ChatMessageKind.FILE) return t('chat.preview.file');
    if (kind === ChatMessageKind.VOICE) return t('chat.preview.voice');
    if (kind === ChatMessageKind.POLL) return t('chat.preview.poll-label');
    if (kind === ChatMessageKind.EVENT) return t('chat.event.label');
    if (kind === ChatMessageKind.CHECKLIST) return t('chat.checklist.label');
    if (kind === ChatMessageKind.CONTACT) return t('chat.contact.label');

    return null;
}

/** A poll's question and the title of an event or a list say what they are, since on their own they read like any other message. */
function withKind(kind: ChatMessageKind, text: string, t: ChatTranslate): string {
    if (text.length === 0) return text;
    if (kind === ChatMessageKind.POLL) return t('chat.preview.poll', { question: text });

    if (kind === ChatMessageKind.EVENT) return t('chat.preview.event', { title: text });

    if (kind === ChatMessageKind.CONTACT) return t('chat.preview.contact', { name: text });

    return kind === ChatMessageKind.CHECKLIST ? t('chat.preview.checklist', { title: text }) : text;
}

/** The line under an inbox row's title. */
export function lastMessageExcerpt(
    preview: Nullable<ChatLastMessagePreview>,
    t: ChatTranslate,
    { isGroup, isSelf, myUserId, time }: ChatNoticeReader & { isGroup: boolean; isSelf?: boolean },
): string {
    if (preview === null) return t('chat.preview.empty');
    // `systemVariables` arrived with contracts 0.76; a chat-api from before it sends none, and the notice then
    // reads as the neutral sentence rather than a pattern with holes.
    if (preview.systemKey !== null) {
        return systemNoticeText(preview.systemKey, preview.systemVariables ?? null, t, { myUserId, time });
    }
    if (preview.isDeleted) return t('chat.preview.deleted');

    const text =
        preview.excerpt !== null && preview.excerpt.length > 0
            ? withKind(preview.kind, preview.excerpt, t)
            : (kindLabel(preview.kind, t) ?? '');

    // Everything in my notes is mine, so "You:" on each would say nothing.
    if (isSelf === true) return text;
    if (preview.isOwn) return t('chat.preview.own', { text });
    const senderName = senderNameOf(preview, t);

    if (isGroup && senderName !== null) return t('chat.preview.sender', { name: senderName, text });

    return text;
}

/** A message in one line, for a label a screen reader reads: its text, what it carries, or that it was deleted. */
export function messageExcerpt(
    message: { body: Nullable<string>; isDeleted: boolean; kind: ChatMessageKind },
    t: ChatTranslate,
    maxLength = 140,
): string {
    if (message.isDeleted) return t('chat.message.deleted');
    if (message.body !== null && message.body.length > 0) {
        const body = message.body.length > maxLength ? `${message.body.slice(0, maxLength - 1)}…` : message.body;

        return withKind(message.kind, body, t);
    }

    return kindLabel(message.kind, t) ?? '';
}

/** The text of a reply's quote. */
export function replyExcerpt(reply: ChatReplyPreview, t: ChatTranslate): string {
    if (reply.isDeleted) return t('chat.message.quote-deleted');
    if (reply.excerpt !== null && reply.excerpt.length > 0) return reply.excerpt;

    return kindLabel(reply.kind, t) ?? '';
}

/** A message reduced to what a reply needs to quote it, for the composer's "replying to" strip. */
export function toReplyPreview(message: ChatMessage): ChatReplyPreview {
    return {
        id: message.id,
        seq: message.seq,
        senderName: message.sender?.displayName ?? null,
        senderIsErased: message.sender?.isErased ?? false,
        kind: message.kind,
        excerpt: message.body,
        isDeleted: message.isDeleted,
    };
}

/**
 * The line under a message in my starred list or my reminders: who said it and what, since each mixes every
 * conversation. A photo, file or voice note sent with no text says what it is.
 */
export function starredExcerpt(entry: Omit<ChatStarredMessage, 'starredAt'>, t: ChatTranslate): string {
    const text =
        entry.excerpt !== null && entry.excerpt.length > 0
            ? withKind(entry.kind, entry.excerpt, t)
            : (kindLabel(entry.kind, t) ?? '');

    if (entry.isOwn) return t('chat.preview.own', { text });
    const senderName = senderNameOf(entry, t);

    return senderName === null ? text : t('chat.preview.sender', { name: senderName, text });
}
