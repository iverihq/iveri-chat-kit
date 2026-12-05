import type { UUID } from '@iveri/contracts';
import type { ForwardChatMessageResult } from '@iveri/contracts/chat';
import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import { useRef } from 'react';

import { createClientMessageId, type ChatApiError } from '../client/index.js';
import { useChatContext } from '../provider/index.js';
import { upsertMessage } from '../util/index.js';

import { updateWindow } from './cache.js';
import { chatQueryKeys } from './query-keys.js';

export interface ForwardChatMessageInput {
    messageId: UUID;
    conversationIds: UUID[];
}

/**
 * Forwards a message. Each conversation keeps one client id for as long as the hook lives, so a retry after a lost
 * answer forwards nothing twice; `chat-api` answers each conversation on its own, and a refused one is in the result.
 */
export function useForwardMessage(): UseMutationResult<
    ForwardChatMessageResult,
    ChatApiError,
    ForwardChatMessageInput
> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();
    const clientIds = useRef(new Map<string, UUID>());

    const clientIdOf = (messageId: UUID, conversationId: UUID): UUID => {
        const key = `${messageId}:${conversationId}`;
        const known = clientIds.current.get(key);
        if (known !== undefined) return known;
        const created = createClientMessageId();
        clientIds.current.set(key, created);

        return created;
    };

    return useMutation<ForwardChatMessageResult, ChatApiError, ForwardChatMessageInput>({
        mutationFn: ({ messageId, conversationIds }) =>
            client.forwardMessage(messageId, {
                targets: conversationIds.map((conversationId) => ({
                    conversationId,
                    clientMessageId: clientIdOf(messageId, conversationId),
                })),
            }),
        onSuccess: (result) => {
            for (const outcome of result.results) {
                if (outcome.message === null) continue;
                const message = outcome.message;
                updateWindow(queryClient, outcome.conversationId, (window) => upsertMessage(window, message));
            }
            void queryClient.invalidateQueries({ queryKey: chatQueryKeys.inboxes() });
        },
    });
}
