import type { Maybe } from '@iveri/contracts';
import type { ChatConversation } from '@iveri/contracts/chat';
import { useEffect, useRef } from 'react';

import { useConversationSettings } from './use-conversation-settings.js';

type MarkContext = Pick<ChatConversation, 'id' | 'isMarkedUnread' | 'isRequest' | 'myLastReadSeq' | 'unreadCount'>;

/**
 * Opening a conversation I marked unread takes the mark away, once per opening.
 *
 * With unread messages behind the mark, reading them takes it away on its own; this is for the mark
 * with nothing unread behind it, where no new position would ever be reported. It reports the position
 * I already had, which `chat-api` accepts for exactly this.
 */
export function useClearUnreadMarkOnOpen(conversation: Maybe<MarkContext>): void {
    const settings = useConversationSettings(conversation?.id);
    const cleared = useRef<Maybe<string>>(undefined);
    const shouldClear =
        conversation?.isMarkedUnread === true && conversation.unreadCount === 0 && !conversation.isRequest;
    const id = conversation?.id;
    const seq = conversation?.myLastReadSeq ?? 0;
    const { markRead } = settings;

    useEffect(() => {
        if (!shouldClear || id === undefined || cleared.current === id) return;
        cleared.current = id;
        void markRead(seq).catch(() => {
            // The mark stays; the next opening tries again.
            cleared.current = undefined;
        });
    }, [shouldClear, id, seq, markRead]);
}
