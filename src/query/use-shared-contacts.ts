import type { Maybe, Nullable, UUID } from '@iveri/contracts';
import type { ChatCommonGroupList, ChatMessage } from '@iveri/contracts/chat';
import {
    useMutation,
    useQuery,
    useQueryClient,
    type UseMutationResult,
    type UseQueryResult,
} from '@tanstack/react-query';
import { useRef } from 'react';

import { createClientMessageId, type ChatApiError } from '../client/index.js';
import { useChatContext } from '../provider/index.js';
import { upsertMessage } from '../util/index.js';

import { invalidateInboxes, updateWindow } from './cache.js';
import { chatQueryKeys, NO_ID } from './query-keys.js';

export interface SendChatContactInput {
    /** The person passed on. */
    userId: UUID;
    conversationIds: readonly UUID[];
}

/** What became of one conversation a person was sent to. */
export interface SendChatContactOutcome {
    conversationId: UUID;
    message: Nullable<ChatMessage>;
    /** Null when it went. */
    error: Nullable<ChatApiError>;
}

/**
 * Passes a person on to one conversation or several. Each is its own message, so one refusing stops none of the others,
 * and each keeps its id for as long as the sender is open: trying again repeats nothing that went. Never fails as a
 * whole; the outcomes say what did.
 */
export function useSendContact(): UseMutationResult<SendChatContactOutcome[], ChatApiError, SendChatContactInput> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();
    const ids = useRef(new Map<string, UUID>());

    return useMutation<SendChatContactOutcome[], ChatApiError, SendChatContactInput>({
        mutationFn: ({ userId, conversationIds }) =>
            Promise.all(
                conversationIds.map(async (conversationId): Promise<SendChatContactOutcome> => {
                    const key = `${conversationId}:${userId}`;
                    const clientMessageId = ids.current.get(key) ?? createClientMessageId();
                    ids.current.set(key, clientMessageId);
                    try {
                        const message = await client.sendMessage(conversationId, {
                            clientMessageId,
                            contactUserId: userId,
                        });

                        return { conversationId, message, error: null };
                    } catch (error: unknown) {
                        return { conversationId, message: null, error: error as ChatApiError };
                    }
                }),
            ),
        onSuccess: async (outcomes) => {
            for (const { conversationId, message } of outcomes) {
                if (message !== null) {
                    updateWindow(queryClient, conversationId, (window) => upsertMessage(window, message));
                }
            }
            await invalidateInboxes(queryClient);
        },
    });
}

/** The groups somebody and I are both in, by name. Network only. */
export function useCommonGroups(userId: Maybe<UUID>): UseQueryResult<ChatCommonGroupList, ChatApiError> {
    const { client } = useChatContext();

    return useQuery<ChatCommonGroupList, ChatApiError>({
        queryKey: chatQueryKeys.commonGroups(userId ?? NO_ID),
        queryFn: ({ signal }) => client.listCommonGroups(userId ?? NO_ID, { signal }),
        enabled: typeof userId === 'string' && userId.length > 0,
    });
}
