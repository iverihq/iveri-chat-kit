import type { Maybe, UUID } from '@iveri/contracts';
import type { ChatMessage, ChatPollVoters, CreateChatPollRequest } from '@iveri/contracts/chat';
import {
    useMutation,
    useQuery,
    useQueryClient,
    type UseMutationResult,
    type UseQueryResult,
} from '@tanstack/react-query';

import { createClientMessageId, type ChatApiError } from '../client/index.js';
import { useChatContext } from '../provider/index.js';
import { applyMyVote, updateMessage, upsertMessage, type ChatMessageWindow } from '../util/index.js';

import { updateWindow } from './cache.js';
import { chatQueryKeys, NO_ID } from './query-keys.js';

/**
 * Sends a poll. Unlike a text there is nothing to show while it travels (its answers need the server's numbering), so
 * it is not optimistic; a retry of the same draft reuses its client id, so a lost answer never makes a second poll.
 */
export function useSendPoll(
    conversationId: Maybe<UUID>,
): UseMutationResult<ChatMessage, ChatApiError, CreateChatPollRequest & { clientMessageId?: UUID }> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();

    return useMutation<ChatMessage, ChatApiError, CreateChatPollRequest & { clientMessageId?: UUID }>({
        mutationFn: ({ clientMessageId, ...poll }) =>
            client.sendMessage(conversationId ?? NO_ID, {
                clientMessageId: clientMessageId ?? createClientMessageId(),
                poll,
            }),
        onSuccess: (message) => {
            updateWindow(queryClient, message.conversationId, (window) => upsertMessage(window, message));
            void queryClient.invalidateQueries({ queryKey: chatQueryKeys.inboxes() });
        },
    });
}

export interface VoteChatPollInput {
    messageId: UUID;
    optionIndexes: number[];
}

interface VoteRollback {
    previous: ChatMessageWindow | undefined;
}

/** Votes, optimistically: the bars move at once and are put back if `chat-api` refuses (a poll closed meanwhile). */
export function useVotePoll(
    conversationId: Maybe<UUID>,
): UseMutationResult<ChatMessage, ChatApiError, VoteChatPollInput, VoteRollback> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();
    const key = chatQueryKeys.messages(conversationId ?? NO_ID);

    return useMutation<ChatMessage, ChatApiError, VoteChatPollInput, VoteRollback>({
        mutationFn: ({ messageId, optionIndexes }) => client.votePoll(messageId, { optionIndexes }),
        onMutate: async ({ messageId, optionIndexes }) => {
            await queryClient.cancelQueries({ queryKey: key });
            const previous = queryClient.getQueryData<ChatMessageWindow>(key);
            if (conversationId !== null && conversationId !== undefined) {
                updateWindow(queryClient, conversationId, (window) =>
                    updateMessage(window, messageId, (message) =>
                        message.poll === null
                            ? message
                            : { ...message, poll: applyMyVote(message.poll, optionIndexes) },
                    ),
                );
            }

            return { previous };
        },
        onError: (_error, _input, rollback) => {
            if (rollback?.previous !== undefined) queryClient.setQueryData(key, rollback.previous);
            void queryClient.invalidateQueries({ queryKey: key });
        },
        onSuccess: (message) => {
            updateWindow(queryClient, message.conversationId, (window) => upsertMessage(window, message));
            void queryClient.invalidateQueries({ queryKey: chatQueryKeys.pollVoters(message.id) });
        },
    });
}

/** Closes a poll for good: its author, or a group's owners and admins (`poll.canClose`). */
export function useClosePoll(conversationId: Maybe<UUID>): UseMutationResult<ChatMessage, ChatApiError, UUID> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();

    return useMutation<ChatMessage, ChatApiError, UUID>({
        mutationFn: (messageId) => client.closePoll(messageId),
        onSuccess: (message) => {
            updateWindow(queryClient, conversationId ?? message.conversationId, (window) =>
                upsertMessage(window, message),
            );
        },
    });
}

/** Who chose what, for a poll that is not anonymous; fetched only while it is asked for. */
export function usePollVoters(messageId: Maybe<UUID>, enabled: boolean): UseQueryResult<ChatPollVoters, ChatApiError> {
    const { client } = useChatContext();

    return useQuery<ChatPollVoters, ChatApiError>({
        queryKey: chatQueryKeys.pollVoters(messageId ?? NO_ID),
        queryFn: ({ signal }) => client.pollVoters(messageId ?? NO_ID, { signal }),
        enabled: enabled && messageId !== null && messageId !== undefined,
    });
}
