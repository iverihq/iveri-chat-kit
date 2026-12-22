import type { Nullable } from '@iveri/contracts';
import type { ChatParticipant, ChatSharedMediaItem } from '@iveri/contracts/chat';

import type { ChatTranslate } from '../i18n/index.js';

import type { ChatThreadItem } from './thread-item.js';

/**
 * The first letter of the first and last words, so "Ana Maria Beridze" reads `AB`.
 *
 * ⚠ Upper-casing Georgian moves a letter from Mkhedruli (`U+10A0–10FF`) to Mtavruli (`U+1C90–1CBF`),
 * so an avatar's initials are the only Georgian outside the usual block. `@iveri/react-kit`'s rule,
 * copied rather than imported so the kit's root needs nothing but React.
 */
export function initialsOf(name: string): string {
    const words = name.split(/\s+/u).filter((part) => part.length > 0);
    const chosen = words.length > 1 ? [words[0], words[words.length - 1]] : words;

    return chosen.map((part) => [...part][0]?.toLocaleUpperCase() ?? '').join('');
}

/** "Nino is typing", "Nino and Giorgi are typing", "3 people are typing". */
export function typingText(names: readonly string[], t: ChatTranslate): Nullable<string> {
    if (names.length === 0) return null;
    if (names.length === 1) return t('chat.typing.one', { name: names[0] });
    if (names.length === 2) return t('chat.typing.two', { first: names[0], second: names[1] });

    return t('chat.typing.many', { count: names.length });
}

/**
 * Where the "new messages" line goes: before the first message somebody else sent after what I had
 * read when I opened the conversation. Read state moves while the conversation is open, so the value
 * passed here is the one captured on opening, or the line would vanish the moment it was seen.
 */
export function firstUnreadKey(items: readonly ChatThreadItem[], lastReadSeq: number): Nullable<string> {
    const first = items.find(
        (item) =>
            item.type === 'message' &&
            !item.message.isOwn &&
            item.message.systemKey === null &&
            item.message.seq > lastReadSeq,
    );

    return first?.key ?? null;
}

/** Somebody a screen names: a sender, a participant, the other person of a conversation. */
export interface ChatNamedPerson {
    displayName: string;
    /** `chat-api` says a member deleted their account; absent from a server older than contracts 0.142. */
    isErased?: boolean;
}

/**
 * The name a reader sees for somebody: "Deleted account" in the reader's language for a member who deleted
 * their account, whose name `chat-api` no longer has, and the conversation's name for them otherwise.
 */
export function personName(person: ChatNamedPerson, t: ChatTranslate): string {
    return person.isErased === true ? t('chat.person.deleted-account') : person.displayName;
}

/**
 * The name somebody goes by to everybody. `displayName` may be the reader's own name for a contact, which nobody else
 * may see, so whatever is written into a message (a mention) uses this.
 */
export function publicName(person: Pick<ChatParticipant, 'displayName' | 'profileName'>): string {
    return person.profileName ?? person.displayName;
}

/** The name on a quote or a preview, whose sender comes as a name and a flag rather than a person. */
export function senderNameOf(
    preview: { senderName: Nullable<string>; senderIsErased?: boolean },
    t: ChatTranslate,
): Nullable<string> {
    return preview.senderIsErased === true ? t('chat.person.deleted-account') : preview.senderName;
}

/** Who shared something, for its line in the shared media list: "You", their name, or a deleted account. */
export function sharedMediaSender(item: ChatSharedMediaItem, t: ChatTranslate): string {
    return item.isOwn ? t('chat.common.you') : (senderNameOf(item, t) ?? '');
}
