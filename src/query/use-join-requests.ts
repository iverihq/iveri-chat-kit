import type { UUID } from '@iveri/contracts';
import type { ChatConversation, ChatJoinRequest } from '@iveri/contracts/chat';
import {
    useMutation,
    useQuery,
    useQueryClient,
    type UseMutationResult,
    type UseQueryResult,
} from '@tanstack/react-query';

import type { ChatApiError } from '../client/index.js';
import { useChatContext } from '../provider/index.js';

import { storeConversation } from './cache.js';
import { chatQueryKeys } from './query-keys.js';

/** Who waits to be let into a group, longest first. Only its owners and admins may ask, so it is off until told. */
export function useJoinRequests(
    conversationId: UUID,
    { enabled }: { enabled: boolean },
): UseQueryResult<ChatJoinRequest[], ChatApiError> {
    const { client } = useChatContext();

    return useQuery<ChatJoinRequest[], ChatApiError>({
        queryKey: chatQueryKeys.joinRequests(conversationId),
        queryFn: ({ signal }) => client.listJoinRequests(conversationId, { signal }),
        enabled,
    });
}

export interface AnswerJoinRequestInput {
    conversationId: UUID;
    userId: UUID;
    /** Lets them in, or turns them down without telling them. */
    letsIn: boolean;
}

/**
 * Answers somebody waiting. The list is read again however it ended: another admin may have answered first, and then
 * the person is no longer there to answer.
 */
export function useAnswerJoinRequest(): UseMutationResult<ChatConversation, ChatApiError, AnswerJoinRequestInput> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();

    return useMutation<ChatConversation, ChatApiError, AnswerJoinRequestInput>({
        mutationFn: ({ conversationId, userId, letsIn }) =>
            letsIn
                ? client.approveJoinRequest(conversationId, userId)
                : client.declineJoinRequest(conversationId, userId),
        onSuccess: (conversation) => storeConversation(queryClient, conversation),
        onError: (_error, { conversationId }) =>
            queryClient.invalidateQueries({ queryKey: chatQueryKeys.conversation(conversationId) }),
        onSettled: (_data, _error, { conversationId }) =>
            queryClient.invalidateQueries({ queryKey: chatQueryKeys.joinRequests(conversationId) }),
    });
}
