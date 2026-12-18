import type { Maybe, UUID } from '@iveri/contracts';
import type { ChatMessage, ChatMessageReactors, ChatStarredMessage } from '@iveri/contracts/chat';
import {
    useInfiniteQuery,
    useMutation,
    useQuery,
    useQueryClient,
    type UseMutationResult,
    type UseQueryResult,
} from '@tanstack/react-query';
import { useMemo } from 'react';

import type { ChatApiError } from '../client/index.js';
import { useChatContext } from '../provider/index.js';
import { updateMessage, upsertMessage, type ChatMessageWindow } from '../util/index.js';

import { updateWindow } from './cache.js';
import { chatQueryKeys, NO_ID } from './query-keys.js';

/** Who reacted to a message, fetched only while something asks to show it. */
export function useMessageReactors(
    messageId: Maybe<UUID>,
    enabled: boolean,
): UseQueryResult<ChatMessageReactors, ChatApiError> {
    const { client } = useChatContext();

    return useQuery<ChatMessageReactors, ChatApiError>({
        queryKey: chatQueryKeys.reactors(messageId ?? NO_ID),
        queryFn: ({ signal }) => client.messageReactors(messageId ?? NO_ID, { signal }),
        enabled: enabled && messageId !== null && messageId !== undefined,
    });
}

export interface StarChatMessageInput {
    messageId: UUID;
    /** False unstars. */
    starred: boolean;
}

interface StarRollback {
    previous: ChatMessageWindow | undefined;
}

/**
 * Stars or unstars a message for me alone, optimistically: the mark moves at once and is put back if `chat-api`
 * refuses. The starred list is fetched again either way.
 */
export function useStarMessage(
    conversationId: Maybe<UUID>,
): UseMutationResult<ChatMessage, ChatApiError, StarChatMessageInput, StarRollback> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();
    const key = chatQueryKeys.messages(conversationId ?? NO_ID);

    return useMutation<ChatMessage, ChatApiError, StarChatMessageInput, StarRollback>({
        mutationFn: ({ messageId, starred }) =>
            starred ? client.starMessage(messageId) : client.unstarMessage(messageId),
        onMutate: async ({ messageId, starred }) => {
            await queryClient.cancelQueries({ queryKey: key });
            const previous = queryClient.getQueryData<ChatMessageWindow>(key);
            if (conversationId !== null && conversationId !== undefined) {
                updateWindow(queryClient, conversationId, (window) =>
                    updateMessage(window, messageId, (message) => ({ ...message, isStarred: starred })),
                );
            }

            return { previous };
        },
        onError: (_error, _input, rollback) => {
            if (rollback?.previous !== undefined) queryClient.setQueryData(key, rollback.previous);
        },
        onSuccess: (message) => {
            updateWindow(queryClient, message.conversationId, (window) => upsertMessage(window, message));
        },
        onSettled: () => {
            void queryClient.invalidateQueries({ queryKey: chatQueryKeys.starredAll() });
        },
    });
}

export interface ChatStarredMessagesState {
    messages: ChatStarredMessage[];
    isLoading: boolean;
    isError: boolean;
    error: ChatApiError | null;
    hasMore: boolean;
    isLoadingMore: boolean;
    loadMore: () => void;
    refetch: () => void;
}

export interface UseStarredMessagesOptions {
    /** Fetched only while true. */
    enabled?: boolean;
    /**
     * Only the stars in this product's conversations, as the inbox is narrowed with the same name, so somebody who is
     * staff in two products sees each product's stars in its own app. Absent lists every conversation.
     */
    product?: Maybe<string>;
}

/** The messages I starred, most recently starred first, a page at a time. */
export function useStarredMessages(options: UseStarredMessagesOptions = {}): ChatStarredMessagesState {
    const { enabled = true, product } = options;
    const { client, currentUserId } = useChatContext();
    const query = useInfiniteQuery({
        queryKey: chatQueryKeys.starred(product),
        queryFn: ({ pageParam, signal }) =>
            client.listStarredMessages({ product: product ?? undefined, cursor: pageParam ?? undefined }, { signal }),
        initialPageParam: null as Maybe<string>,
        getNextPageParam: (page) => page.nextCursor ?? undefined,
        enabled: enabled && currentUserId !== null,
    });

    const messages = useMemo(() => {
        const seen = new Set<UUID>();

        return (query.data?.pages ?? [])
            .flatMap((page) => page.messages)
            .filter((entry) => !seen.has(entry.messageId) && seen.add(entry.messageId));
    }, [query.data]);

    return {
        messages,
        isLoading: query.isPending && enabled,
        isError: query.isError,
        error: query.error as ChatApiError | null,
        hasMore: query.hasNextPage,
        isLoadingMore: query.isFetchingNextPage,
        loadMore: (): void => {
            void query.fetchNextPage();
        },
        refetch: (): void => {
            void query.refetch();
        },
    };
}
