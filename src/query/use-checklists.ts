import type { UUID } from '@iveri/contracts';
import type {
    ChatChecklistList,
    ChatMessage,
    CreateChatChecklistRequest,
    NewChatChecklistItem,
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
import { applyMyTick, updateMessage, upsertMessage } from '../util/index.js';

import { invalidateInboxes, updateWindow } from './cache.js';
import { chatQueryKeys } from './query-keys.js';
import { useChatProfile } from './use-profile.js';

async function refreshChecklist(queryClient: QueryClient, message: ChatMessage): Promise<void> {
    updateWindow(queryClient, message.conversationId, (window) => upsertMessage(window, message));
    await queryClient.invalidateQueries({ queryKey: chatQueryKeys.checklists(message.conversationId) });
}

export type SendChatChecklistInput = CreateChatChecklistRequest & {
    /** Kept for as long as it is the same draft, so a retry after a lost answer makes one list. */
    clientMessageId: UUID;
};

/** Sends a shared list. Not optimistic, as an event is not: the form stays open until it is there. */
export function useSendChecklist(
    conversationId: UUID,
): UseMutationResult<ChatMessage, ChatApiError, SendChatChecklistInput> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();

    return useMutation<ChatMessage, ChatApiError, SendChatChecklistInput>({
        mutationFn: ({ clientMessageId, ...checklist }) =>
            client.sendMessage(conversationId, { clientMessageId, checklist }),
        onSuccess: async (message) => {
            await Promise.all([refreshChecklist(queryClient, message), invalidateInboxes(queryClient)]);
        },
    });
}

export interface TickChecklistItemInput {
    messageId: UUID;
    itemId: UUID;
    /** False unticks it. */
    isDone: boolean;
}

interface TickRollback {
    undo: () => void;
}

/**
 * Ticks or unticks one thing at once, put back if `chat-api` refuses. Only that thing is put back, never the whole
 * window: several things are ticked one after another faster than the answers come, and one refused must not undo the
 * rest. For the same reason an answer is taken only when no other tick of this list is still on its way.
 */
export function useTickChecklistItem(
    conversationId: UUID,
): UseMutationResult<ChatMessage, ChatApiError, TickChecklistItemInput, TickRollback> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();
    const profile = useChatProfile();
    const key = chatQueryKeys.messages(conversationId);
    const mutationKey = [...chatQueryKeys.checklists(conversationId), 'tick'];

    return useMutation<ChatMessage, ChatApiError, TickChecklistItemInput, TickRollback>({
        mutationKey,
        mutationFn: ({ messageId, itemId, isDone }) =>
            isDone ? client.tickChecklistItem(messageId, itemId) : client.untickChecklistItem(messageId, itemId),
        onMutate: async ({ messageId, itemId, isDone }) => {
            await queryClient.cancelQueries({ queryKey: key });
            const draw = (done: boolean): void => {
                updateWindow(queryClient, conversationId, (window) =>
                    updateMessage(window, messageId, (message) =>
                        message.checklist === null || message.checklist === undefined
                            ? message
                            : {
                                  ...message,
                                  checklist: applyMyTick(message.checklist, {
                                      itemId,
                                      isDone: done,
                                      name: profile.data?.displayName ?? null,
                                      now: new Date(),
                                  }),
                              },
                    ),
                );
            };
            draw(isDone);

            return {
                undo: (): void => {
                    draw(!isDone);
                },
            };
        },
        onError: (_error, _input, rollback) => {
            rollback?.undo();
        },
        onSettled: async (message) => {
            const isLast = queryClient.isMutating({ mutationKey }) === 1;
            if (!isLast) return;
            if (message === undefined) await queryClient.invalidateQueries({ queryKey: key });
            else await refreshChecklist(queryClient, message);
        },
    });
}

export interface AddChecklistItemsInput {
    messageId: UUID;
    items: NewChatChecklistItem[];
}

export function useAddChecklistItems(): UseMutationResult<ChatMessage, ChatApiError, AddChecklistItemsInput> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();

    return useMutation<ChatMessage, ChatApiError, AddChecklistItemsInput>({
        mutationFn: ({ messageId, items }) => client.addChecklistItems(messageId, { items }),
        onSuccess: (message) => refreshChecklist(queryClient, message),
    });
}

/** Takes one thing off for everybody. Offered only where `item.canRemove`. */
export function useRemoveChecklistItem(): UseMutationResult<
    ChatMessage,
    ChatApiError,
    { messageId: UUID; itemId: UUID }
> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();

    return useMutation<ChatMessage, ChatApiError, { messageId: UUID; itemId: UUID }>({
        mutationFn: ({ messageId, itemId }) => client.removeChecklistItem(messageId, itemId),
        onSuccess: (message) => refreshChecklist(queryClient, message),
    });
}

/** One conversation's lists, newest first, with how much of each is done. */
export function useChecklists(
    conversationId: UUID,
    { enabled = true }: { enabled?: boolean } = {},
): UseQueryResult<ChatChecklistList, ChatApiError> {
    const { client, allowChecklists } = useChatContext();
    const status = useChatRealtimeStatus();

    return useQuery<ChatChecklistList, ChatApiError>({
        queryKey: chatQueryKeys.checklists(conversationId),
        queryFn: ({ signal }) => client.listChecklists(conversationId, { signal }),
        enabled: enabled && allowChecklists,
        refetchInterval: conversationPollInterval(status),
    });
}
