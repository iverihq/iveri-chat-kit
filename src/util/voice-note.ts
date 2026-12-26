import type { Maybe, Nullable, UUID } from '@iveri/contracts';
import { ChatMessageKind } from '@iveri/contracts/chat';
import type { ChatConversation, ChatMessage } from '@iveri/contracts/chat';

import type { ChatTranslate } from '../i18n/index.js';

import { formatNumber } from './format-number.js';
import { personName } from './people.js';

/** How fast a voice note can be played, in the order the control goes through them. */
export const VOICE_SPEEDS = [1, 1.5, 2] as const;

export type ChatVoiceSpeed = (typeof VOICE_SPEEDS)[number];

/** Names written out before the rest are counted, in a line under a voice note. */
const HEARD_NAMES = 4;

export function nextVoiceSpeed(speed: ChatVoiceSpeed): ChatVoiceSpeed {
    return VOICE_SPEEDS[(VOICE_SPEEDS.indexOf(speed) + 1) % VOICE_SPEEDS.length];
}

/** "1.5×", with the decimal sign the reader's language uses. */
export function formatVoiceSpeed(speed: ChatVoiceSpeed, locale: string): string {
    return `${formatNumber(speed, locale)}×`;
}

/** What a device kept, read back: anything that is not a speed offered now is the ordinary one. */
export function parseVoiceSpeed(value: Maybe<string>): ChatVoiceSpeed {
    return VOICE_SPEEDS.find((speed) => String(speed) === value) ?? 1;
}

/**
 * Whether somebody sent me this voice note and I have not listened to it. False where `chat-api` keeps no such thing
 * (a product's conversation, one sent before it did), so nothing there looks waiting for ever.
 */
export function isUnheardVoiceNote(message: Pick<ChatMessage, 'isOwn' | 'isDeleted' | 'voice'>): boolean {
    return !message.isOwn && !message.isDeleted && message.voice?.isHeard === false;
}

/**
 * What plays by itself when a voice note ends: the next one I have not listened to, as long as nothing but voice notes
 * stands between. Words or a photograph in between end the run, since somebody listening would hear past them.
 */
export function nextVoiceNote(messages: readonly ChatMessage[], messageId: UUID): Nullable<UUID> {
    const start = messages.findIndex((message) => message.id === messageId);
    if (start < 0) return null;
    for (const message of messages.slice(start + 1)) {
        if (message.isDeleted || message.kind !== ChatMessageKind.VOICE) return null;
        if (isUnheardVoiceNote(message)) return message.id;
    }

    return null;
}

/**
 * Who has listened to a voice note of mine, in words: "Heard" between two people, names in a group. Null for somebody
 * else's, and until anybody has. The server already leaves out whoever may not be named.
 */
export function heardText(
    message: Pick<ChatMessage, 'isOwn' | 'isDeleted' | 'voice'>,
    conversation: Pick<ChatConversation, 'isGroup' | 'participants'>,
    t: ChatTranslate,
): Nullable<string> {
    const heardBy = message.voice?.heardBy ?? [];
    if (!message.isOwn || message.isDeleted || heardBy.length === 0) return null;
    if (!conversation.isGroup) return t('chat.voice.heard');

    const names = heardBy.flatMap((userId) => {
        const person = conversation.participants.find((participant) => participant.userId === userId);

        return person === undefined ? [] : [personName(person, t)];
    });
    const shown = names.slice(0, HEARD_NAMES);
    // Somebody no longer in the group's list is still counted.
    const others = heardBy.length - shown.length;
    if (shown.length === 0) return t('chat.voice.heard-count', { count: others });

    return others === 0
        ? t('chat.voice.heard-by', { names: shown.join(', ') })
        : t('chat.voice.heard-by-more', { names: shown.join(', '), count: others });
}
