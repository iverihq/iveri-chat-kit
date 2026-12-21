import type { UUID } from '@iveri/contracts';
import type {
    ChatMessage,
    ChatScheduledMessage,
    ChatScheduledMessages,
    ScheduleChatMessageRequest,
    UpdateScheduledChatMessageRequest,
} from '@iveri/contracts/chat';
import {
    useMutation,
    useQuery,
    useQueryClient,
    type QueryClient,
    type UseMutationResult,
    type UseQueryResult,
} from '@tanstack/react-query';

import type { ChatApiError } from '../client/index.js';
import { useChatContext, useChatRealtimeStatus } from '../provider/index.js';
import { conversationPollInterval } from '../realtime/index.js';
import { upsertMessage } from '../util/index.js';

import { updateWindow } from './cache.js';
import { chatQueryKeys } from './query-keys.js';

/** The list, and the counts the thread and the inbox read off the conversation. */
async function refreshScheduled(queryClient: QueryClient, conversationId: UUID): Promise<void> {
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: chatQueryKeys.scheduled(conversationId) }),
        queryClient.invalidateQueries({ queryKey: chatQueryKeys.conversation(conversationId) }),
        queryClient.invalidateQueries({ queryKey: chatQueryKeys.inboxes() }),
    ]);
}

/** My scheduled messages in one conversation, the ones that could not go out included. Read while a list is open. */
export function useScheduledMessages(conversationId: UUID): UseQueryResult<ChatScheduledMessages, ChatApiError> {
    const { client } = useChatContext();
    const status = useChatRealtimeStatus();

    return useQuery<ChatScheduledMessages, ChatApiError>({
        queryKey: chatQueryKeys.scheduled(conversationId),
        queryFn: ({ signal }) => client.listScheduledMessages(conversationId, { signal }),
        refetchInterval: conversationPollInterval(status),
    });
}

/**
 * Schedules a message. The caller keeps one `clientMessageId` for as long as it is the same message, so a retry
 * after a lost answer schedules nothing twice.
 */
export function useScheduleMessage(
    conversationId: UUID,
): UseMutationResult<ChatScheduledMessage, ChatApiError, ScheduleChatMessageRequest> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();

    return useMutation<ChatScheduledMessage, ChatApiError, ScheduleChatMessageRequest>({
        mutationFn: (body) => client.scheduleMessage(conversationId, body),
        onSettled: () => refreshScheduled(queryClient, conversationId),
    });
}

export type UpdateScheduledMessageInput = UpdateScheduledChatMessageRequest & { scheduledMessageId: UUID };

/** New words, a new time, or both. */
export function useUpdateScheduledMessage(
    conversationId: UUID,
): UseMutationResult<ChatScheduledMessage, ChatApiError, UpdateScheduledMessageInput> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();

    return useMutation<ChatScheduledMessage, ChatApiError, UpdateScheduledMessageInput>({
        mutationFn: ({ scheduledMessageId, ...body }) => client.updateScheduledMessage(scheduledMessageId, body),
        onSettled: () => refreshScheduled(queryClient, conversationId),
    });
}

export function useCancelScheduledMessage(conversationId: UUID): UseMutationResult<void, ChatApiError, UUID> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();

    return useMutation<void, ChatApiError, UUID>({
        mutationFn: (scheduledMessageId) => client.cancelScheduledMessage(scheduledMessageId),
        onSettled: () => refreshScheduled(queryClient, conversationId),
    });
}

/** Sends one now instead of at its time; it is an ordinary message from then on. */
export function useSendScheduledNow(conversationId: UUID): UseMutationResult<ChatMessage, ChatApiError, UUID> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();

    return useMutation<ChatMessage, ChatApiError, UUID>({
        mutationFn: (scheduledMessageId) => client.sendScheduledNow(scheduledMessageId),
        onSuccess: (message) => {
            updateWindow(queryClient, conversationId, (window) => upsertMessage(window, message));
        },
        onSettled: () => refreshScheduled(queryClient, conversationId),
    });
}
