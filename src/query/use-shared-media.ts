import type { Maybe, UUID } from '@iveri/contracts';
import type { ChatAttachmentKind, ChatSharedMediaItem } from '@iveri/contracts/chat';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { ChatApiError } from '../client/index.js';
import { useChatContext } from '../provider/index.js';

import { chatQueryKeys } from './query-keys.js';

export interface ChatSharedMediaState {
    items: ChatSharedMediaItem[];
    isLoading: boolean;
    isError: boolean;
    error: ChatApiError | null;
    hasMore: boolean;
    isLoadingMore: boolean;
    loadMore: () => void;
    refetch: () => void;
}

/** Everything of one kind shared in a conversation that I may see, newest first, a page at a time. */
export function useSharedMedia(conversationId: UUID, kind: ChatAttachmentKind): ChatSharedMediaState {
    const { client } = useChatContext();
    const query = useInfiniteQuery({
        queryKey: chatQueryKeys.sharedMedia(conversationId, kind),
        queryFn: ({ pageParam, signal }) =>
            client.listSharedMedia(conversationId, { kind, cursor: pageParam ?? undefined }, { signal }),
        initialPageParam: null as Maybe<string>,
        getNextPageParam: (page) => page.nextCursor ?? undefined,
    });

    const items = useMemo(() => {
        const seen = new Set<UUID>();

        return (query.data?.pages ?? [])
            .flatMap((page) => page.items)
            .filter((item) => !seen.has(item.attachment.id) && seen.add(item.attachment.id));
    }, [query.data]);

    return {
        items,
        isLoading: query.isPending,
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
