import type { Maybe, Nullable, UUID } from '@iveri/contracts';
import type {
    ChatEventAnswer,
    ChatEventAnswers,
    ChatEventList,
    ChatMessage,
    CreateChatEventRequest,
    UpdateChatEventRequest,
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
import { applyMyAnswer, updateMessage, upsertMessage, type ChatMessageWindow } from '../util/index.js';

import { invalidateInboxes, updateWindow } from './cache.js';
import { chatQueryKeys, NO_ID } from './query-keys.js';

/** The lists an event is in, and who is coming to it. Nothing off screen is fetched. */
async function refreshEvent(queryClient: QueryClient, message: ChatMessage): Promise<void> {
    updateWindow(queryClient, message.conversationId, (window) => upsertMessage(window, message));
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: chatQueryKeys.eventsAll() }),
        queryClient.invalidateQueries({ queryKey: chatQueryKeys.eventAnswers(message.id) }),
    ]);
}

export type SendChatEventInput = CreateChatEventRequest & {
    /** Kept for as long as it is the same draft, so a retry after a lost answer makes one event. */
    clientMessageId: UUID;
};

/** Sends an event to a group. Not optimistic, as a poll is not: the form stays open until it is there. */
export function useSendEvent(conversationId: UUID): UseMutationResult<ChatMessage, ChatApiError, SendChatEventInput> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();

    return useMutation<ChatMessage, ChatApiError, SendChatEventInput>({
        mutationFn: ({ clientMessageId, ...event }) => client.sendMessage(conversationId, { clientMessageId, event }),
        onSuccess: async (message) => {
            await Promise.all([refreshEvent(queryClient, message), invalidateInboxes(queryClient)]);
        },
    });
}

export type UpdateChatEventInput = UpdateChatEventRequest & { messageId: UUID };

export function useUpdateEvent(): UseMutationResult<ChatMessage, ChatApiError, UpdateChatEventInput> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();

    return useMutation<ChatMessage, ChatApiError, UpdateChatEventInput>({
        mutationFn: ({ messageId, ...changes }) => client.updateEvent(messageId, changes),
        onSuccess: (message) => refreshEvent(queryClient, message),
    });
}

/** Calls an event off for good: its author, or a group's owners and admins (`event.canCancel`). */
export function useCancelEvent(): UseMutationResult<ChatMessage, ChatApiError, UUID> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();

    return useMutation<ChatMessage, ChatApiError, UUID>({
        mutationFn: (messageId) => client.cancelEvent(messageId),
        onSuccess: (message) => refreshEvent(queryClient, message),
    });
}

export interface AnswerChatEventInput {
    messageId: UUID;
    /** Null takes my answer back. */
    answer: Nullable<ChatEventAnswer>;
}

/** Says whether I am coming, at once, put back if `chat-api` refuses (it started, or was called off meanwhile). */
export function useAnswerEvent(
    conversationId: UUID,
): UseMutationResult<ChatMessage, ChatApiError, AnswerChatEventInput, { previous: ChatMessageWindow | undefined }> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();
    const key = chatQueryKeys.messages(conversationId);

    return useMutation({
        mutationFn: ({ messageId, answer }) => client.answerEvent(messageId, { answer }),
        onMutate: async ({ messageId, answer }) => {
            await queryClient.cancelQueries({ queryKey: key });
            const previous = queryClient.getQueryData<ChatMessageWindow>(key);
            updateWindow(queryClient, conversationId, (window) =>
                updateMessage(window, messageId, (message) =>
                    message.event === null || message.event === undefined
                        ? message
                        : { ...message, event: applyMyAnswer(message.event, answer) },
                ),
            );

            return { previous };
        },
        onError: (_error, _input, rollback) => {
            if (rollback?.previous !== undefined) queryClient.setQueryData(key, rollback.previous);
            void queryClient.invalidateQueries({ queryKey: key });
        },
        onSuccess: (message) => refreshEvent(queryClient, message),
    });
}

/** Who is coming, maybe coming and not coming. Fetched only while it is asked for. */
export function useEventAnswers(messageId: UUID): UseQueryResult<ChatEventAnswers, ChatApiError> {
    const { client } = useChatContext();

    return useQuery<ChatEventAnswers, ChatApiError>({
        queryKey: chatQueryKeys.eventAnswers(messageId),
        queryFn: ({ signal }) => client.listEventAnswers(messageId, { signal }),
    });
}

/** One group's events still to come, or mine across every group when no conversation is given. */
export function useEvents(
    conversationId: Maybe<UUID>,
    { enabled = true }: { enabled?: boolean } = {},
): UseQueryResult<ChatEventList, ChatApiError> {
    const { client, allowEvents } = useChatContext();
    const status = useChatRealtimeStatus();
    const isMine = conversationId === null || conversationId === undefined;

    return useQuery<ChatEventList, ChatApiError>({
        queryKey: isMine ? chatQueryKeys.myEvents() : chatQueryKeys.events(conversationId),
        queryFn: ({ signal }) =>
            isMine ? client.listMyEvents({ signal }) : client.listEvents(conversationId ?? NO_ID, { signal }),
        enabled: enabled && allowEvents,
        refetchInterval: conversationPollInterval(status),
    });
}
