import type { Maybe, UUID } from '@iveri/contracts';
import type { ChatConversation, ChatMentionedMessage, ChatMentionedMessagePage } from '@iveri/contracts/chat';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';

import type { ChatApiError } from '../client/index.js';
import { useChatContext } from '../provider/index.js';
import { mentionsAfter } from '../util/index.js';

import { chatQueryKeys, NO_ID } from './query-keys.js';
import type { ChatMessagesState } from './use-messages.js';

/** The most `chat-api` answers at once, and one more than an inbox counts as unread. */
const MOST_AT_ONCE = 100;

export interface ChatMentionedMessagesState {
    messages: ChatMentionedMessage[];
    isLoading: boolean;
    isError: boolean;
    error: ChatApiError | null;
    hasMore: boolean;
    isLoadingMore: boolean;
    loadMore: () => void;
    refetch: () => void;
}

export interface UseMentionedMessagesOptions {
    /** Fetched only while true. */
    enabled?: boolean;
    /** Only in this product's conversations, as the inbox is narrowed with the same name. */
    product?: Maybe<string>;
}

/** The messages that name me with `@`, newest first, a page at a time. */
export function useMentionedMessages(options: UseMentionedMessagesOptions = {}): ChatMentionedMessagesState {
    const { enabled = true, product } = options;
    const { client, currentUserId } = useChatContext();
    const query = useInfiniteQuery({
        queryKey: chatQueryKeys.mentions(product),
        queryFn: ({ pageParam, signal }) =>
            client.listMentionedMessages({ product: product ?? undefined, cursor: pageParam ?? undefined }, { signal }),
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

export interface UnseenMentions {
    /** Where the conversation names me and I have not looked yet, oldest first. */
    seqs: readonly number[];
    /** These have been on screen, or were gone to. */
    markSeen: (seqs: readonly number[]) => void;
}

interface SeenIn {
    conversationId: UUID;
    seqs: ReadonlySet<number>;
}

const NONE: readonly number[] = [];
const NOTHING_SEEN: ReadonlySet<number> = new Set();

/**
 * Where an open group names me after my read position when I opened it, less what has been on screen since. Read from
 * the messages held; the server is asked only when what I have not read reaches further back than they do.
 */
export function useUnseenMentions(
    conversation: Maybe<ChatConversation>,
    messages: ChatMessagesState,
    openedLastReadSeq: number,
): UnseenMentions {
    const { client, currentUserId, allowMentions } = useChatContext();
    const id = conversation?.id;
    const isOffered = allowMentions && conversation?.isGroup === true && !conversation.isRequest;
    const oldestHeld = messages.window.messages.at(0)?.seq;
    const [seen, setSeen] = useState<SeenIn | null>(null);

    const further = useQuery<ChatMentionedMessagePage, ChatApiError>({
        queryKey: chatQueryKeys.mentionsAfter(id ?? NO_ID, openedLastReadSeq),
        queryFn: ({ signal }) => client.listMentionedMessages({ conversationId: id, limit: MOST_AT_ONCE }, { signal }),
        enabled: isOffered && messages.hasOlder && oldestHeld !== undefined && oldestHeld > openedLastReadSeq + 1,
        // What is further back than the messages held does not change while somebody reads.
        staleTime: Number.POSITIVE_INFINITY,
    });

    const seenHere = seen !== null && seen.conversationId === id ? seen.seqs : NOTHING_SEEN;
    const seqs = useMemo(
        () =>
            isOffered
                ? mentionsAfter(messages.window.messages, further.data?.messages ?? [], {
                      after: openedLastReadSeq,
                      myUserId: currentUserId ?? null,
                  }).filter((seq) => !seenHere.has(seq))
                : NONE,
        [isOffered, messages.window.messages, further.data, openedLastReadSeq, currentUserId, seenHere],
    );

    const markSeen = useCallback(
        (now: readonly number[]): void => {
            if (id === undefined) return;
            setSeen((held) => {
                const before = held !== null && held.conversationId === id ? held.seqs : NOTHING_SEEN;
                // The same object when nothing is new, so reporting it on every scroll renders nothing.
                if (held !== null && held.conversationId === id && now.every((seq) => before.has(seq))) return held;

                return { conversationId: id, seqs: new Set([...before, ...now]) };
            });
        },
        [id],
    );

    return useMemo(() => ({ seqs, markSeen }), [seqs, markSeen]);
}
