import type { ChatConversationSummary } from '@iveri/contracts/chat';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useChatContext } from '../provider/index.js';

import { updateConversationEverywhere } from './cache.js';

/** How long typing has to pause before what is written is kept. */
export const DRAFT_SAVE_DELAY_MS = 1000;

export interface ChatConversationDraft {
    /** What was kept here when the composer opened, to start the field with. Empty when nothing was. */
    initialText: string;
    /** Every change of the field. It is kept once typing pauses, and when the composer closes. */
    change: (text: string) => void;
    /** The text went as a message, which `chat-api` takes as using the draft up: nothing is left to keep. */
    sent: () => void;
}

/** Blank text is no draft, which is how `chat-api` reads it too. */
function keptText(text: string): string {
    return text.trim().length === 0 ? '' : text;
}

/**
 * What I started writing in a conversation and have not sent, kept on the server so it is there on every device
 * I use and named on the inbox row. A `chat-api` older than drafts sends no `draft` at all, and then nothing is
 * saved, since it would refuse the field.
 */
export function useConversationDraft(conversation: ChatConversationSummary): ChatConversationDraft {
    const { client } = useChatContext();
    const queryClient = useQueryClient();
    const conversationId = conversation.id;
    const isSupported = conversation.draft !== undefined;
    const [initialText] = useState(() => conversation.draft?.text ?? '');
    // What the server holds as far as this device knows; null when that is unknown after a failed save.
    const saved = useRef<string | null>(keptText(initialText));
    const pending = useRef<string | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const flush = useCallback((): void => {
        if (timer.current !== null) clearTimeout(timer.current);
        timer.current = null;
        const text = pending.current;
        pending.current = null;
        if (text === null || !isSupported) return;
        const kept = keptText(text);
        if (kept === saved.current) return;

        saved.current = kept;
        updateConversationEverywhere(queryClient, conversationId, (summary) => ({
            ...summary,
            draft: kept === '' ? null : { text: kept, updatedAt: new Date().toISOString() },
        }));
        client.updateMySettings(conversationId, { draft: kept === '' ? null : kept }).catch(() => {
            // Not kept this time. Forgetting what was saved makes the next change send it again, and the text is
            // still in the field meanwhile; a draft is never worth an error in front of somebody typing.
            saved.current = null;
        });
    }, [client, conversationId, isSupported, queryClient]);

    const change = useCallback(
        (text: string): void => {
            if (!isSupported) return;
            pending.current = text;
            if (timer.current !== null) clearTimeout(timer.current);
            timer.current = setTimeout(flush, DRAFT_SAVE_DELAY_MS);
        },
        [flush, isSupported],
    );

    const sent = useCallback((): void => {
        if (timer.current !== null) clearTimeout(timer.current);
        timer.current = null;
        pending.current = null;
        saved.current = '';
        if (!isSupported) return;
        updateConversationEverywhere(queryClient, conversationId, (summary) => ({ ...summary, draft: null }));
    }, [conversationId, isSupported, queryClient]);

    // Leaving the conversation keeps whatever was typed since the last pause.
    useEffect(() => flush, [flush]);

    return { initialText, change, sent };
}
