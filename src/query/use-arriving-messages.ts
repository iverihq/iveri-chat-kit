import type { Nullable, UUID } from '@iveri/contracts';
import { CHAT_MESSAGE_MAX_LENGTH, ChatMessageKind } from '@iveri/contracts/chat';
import type { ChatMessage } from '@iveri/contracts/chat';
import { useState } from 'react';

import { useChatContext, useNow } from '../provider/index.js';
import { messageExcerpt, personName, systemNoticeText } from '../util/index.js';

/** After a time without a connection many arrive at once; the last few are read, the rest are on the page. */
const READ_AT_ONCE = 3;

export interface ArrivingMessagesOptions {
    conversationId: UUID;
    messages: readonly ChatMessage[];
    /** Whether the conversation's own first page is here: what it holds has not just arrived. */
    isLoaded: boolean;
}

export interface ArrivingLine {
    id: UUID;
    text: string;
}

interface Heard {
    conversationId: UUID;
    seq: number;
    lines: ArrivingLine[];
}

const NONE: ArrivingLine[] = [];

/**
 * What a screen reader is told as messages of others arrive, each once: who, and what they wrote.
 *
 * The list of messages is not a live region itself. A screen reader would read whatever is added to it: a page of older
 * messages, the three buttons of every new one, a reaction, and my own message twice, on its way and arrived.
 */
export function useArrivingMessages({ conversationId, messages, isLoaded }: ArrivingMessagesOptions): ArrivingLine[] {
    const { translate, locale, timeZone, currentUserId } = useChatContext();
    const now = useNow();
    const [heard, setHeard] = useState<Nullable<Heard>>(null);
    const newestSeq = messages.at(-1)?.seq ?? 0;

    const lineOf = (message: ChatMessage): string => {
        if (message.kind === ChatMessageKind.SYSTEM) {
            return systemNoticeText(message.systemKey ?? '', message.systemVariables, translate, {
                myUserId: currentUserId,
                time: { locale, timeZone, now },
            });
        }
        const text = messageExcerpt(message, translate, CHAT_MESSAGE_MAX_LENGTH);

        return message.sender === null ? text : `${personName(message.sender, translate)}. ${text}`;
    };

    // Adjusted during render, React's pattern for state that follows a prop.
    if (isLoaded && heard?.conversationId !== conversationId) {
        setHeard({ conversationId, seq: newestSeq, lines: [] });
    } else if (isLoaded && heard !== null && newestSeq > heard.seq) {
        const arrived = messages.filter(({ seq, isOwn, isDeleted }) => seq > heard.seq && !isOwn && !isDeleted);
        setHeard({
            conversationId,
            seq: newestSeq,
            lines:
                arrived.length === 0
                    ? heard.lines
                    : arrived.slice(-READ_AT_ONCE).map((message) => ({ id: message.id, text: lineOf(message) })),
        });
    }

    return heard?.lines ?? NONE;
}
