import type { UUID } from '@iveri/contracts';
import type { ChatRefusal, ForwardChatMessageResult } from '@iveri/contracts/chat';
import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import { useRef } from 'react';

import { createClientMessageId, isChatApiError, type ChatApiError } from '../client/index.js';
import { useChatContext } from '../provider/index.js';
import { upsertMessage } from '../util/index.js';

import { updateWindow } from './cache.js';
import { chatQueryKeys } from './query-keys.js';

export interface ForwardChatMessageInput {
    messageId: UUID;
    conversationIds: UUID[];
}

/** One client id for each message in each conversation, for as long as the hook lives. */
function useForwardClientIds(): (messageId: UUID, conversationId: UUID) => UUID {
    const clientIds = useRef(new Map<string, UUID>());

    return (messageId, conversationId) => {
        const key = `${messageId}:${conversationId}`;
        const known = clientIds.current.get(key);
        if (known !== undefined) return known;
        const created = createClientMessageId();
        clientIds.current.set(key, created);

        return created;
    };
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
    const clientIdOf = useForwardClientIds();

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

export interface ForwardChatMessagesInput {
    /** Messages of one conversation. They arrive in the order they were said, whatever order they are named in. */
    messageIds: UUID[];
    conversationIds: UUID[];
}

export interface ForwardChatMessagesOutcome {
    conversationId: UUID;
    /** Null when everything arrived there. */
    refusal: ChatRefusal | null;
}

/**
 * Forwards several messages of one conversation, one request for each conversation they go to. A conversation that
 * refuses them takes none and is in the answer; the others keep theirs. Anything else that goes wrong stops there and
 * is thrown, and trying again sends nothing twice, since each message keeps its client id in each conversation.
 */
export function useForwardMessages(): UseMutationResult<
    ForwardChatMessagesOutcome[],
    ChatApiError,
    ForwardChatMessagesInput
> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();
    const clientIdOf = useForwardClientIds();

    return useMutation<ForwardChatMessagesOutcome[], ChatApiError, ForwardChatMessagesInput>({
        mutationFn: async ({ messageIds, conversationIds }) => {
            const outcomes: ForwardChatMessagesOutcome[] = [];

            for (const conversationId of conversationIds) {
                try {
                    const { messages } = await client.forwardMessages(conversationId, {
                        messages: messageIds.map((messageId) => ({
                            messageId,
                            clientMessageId: clientIdOf(messageId, conversationId),
                        })),
                    });
                    updateWindow(queryClient, conversationId, (window) => messages.reduce(upsertMessage, window));
                    outcomes.push({ conversationId, refusal: null });
                } catch (error: unknown) {
                    if (!isChatApiError(error) || error.refusal === null) throw error;
                    outcomes.push({ conversationId, refusal: error.refusal });
                }
            }

            return outcomes;
        },
        onSettled: () => queryClient.invalidateQueries({ queryKey: chatQueryKeys.inboxes() }),
    });
}
