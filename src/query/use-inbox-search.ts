import type { Maybe, UUID } from '@iveri/contracts';
import type { ChatConversationSummary, ChatInboxFolder, ChatMessageSearchHit } from '@iveri/contracts/chat';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { ChatApiError } from '../client/index.js';
import { useChatContext } from '../provider/index.js';
import { matchesConversation } from '../util/index.js';

import { chatQueryKeys } from './query-keys.js';
import { useMessageSearch } from './use-people.js';

/** How many of my conversations a search looks through by name. */
export const INBOX_SEARCH_LIMIT = 500;

/** The most `chat-api` gives at once. */
const PAGE = 100;

export interface UseInboxSearchOptions {
    folder: ChatInboxFolder;
    /** What is on screen already, so its matches show while the rest is fetched, and stay up to date. */
    loaded: readonly ChatConversationSummary[];
    /** Whether `loaded` is all there is. */
    isComplete: boolean;
    product?: Maybe<string>;
    folderId?: Maybe<UUID>;
}

export interface ChatInboxSearch {
    /** What was typed, trimmed; empty while nobody searches. */
    query: string;
    isSearching: boolean;
    /** My conversations whose name, handle or label has it; all of `loaded` while nobody searches. */
    conversations: readonly ChatConversationSummary[];
    /** Messages whose text has it, in any of my conversations. */
    messages: ChatMessageSearchHit[];
    /** The messages could not be searched; the conversations found still stand. */
    isError: boolean;
    /** Nothing matches, said only once everything was looked through. */
    hasNothing: boolean;
}

/**
 * The inbox's search: conversations by name, messages by text from `chat-api`.
 *
 * The inbox comes in pages, so the names past the first ones are fetched when somebody searches: a person last written
 * to in spring is found as surely as yesterday's. That list is asked for once and never polled.
 */
export function useInboxSearch(input: string, options: UseInboxSearchOptions): ChatInboxSearch {
    const { client, translate, locale } = useChatContext();
    const { folder, loaded, isComplete, product, folderId } = options;
    const query = input.trim();
    const isSearching = query.length > 0;
    const found = useMessageSearch(input, folderId);
    const names = useQuery<ChatConversationSummary[], ChatApiError>({
        queryKey: chatQueryKeys.inboxNames(folder, product, folderId),
        queryFn: async ({ signal }) => {
            const all: ChatConversationSummary[] = [];
            let cursor: Maybe<string> = null;
            do {
                const page = await client.listConversations(
                    { folder, folderId, product, cursor, limit: PAGE },
                    { signal },
                );
                all.push(...page.conversations);
                cursor = page.nextCursor;
            } while (typeof cursor === 'string' && all.length < INBOX_SEARCH_LIMIT);

            return all;
        },
        enabled: isSearching && !isComplete,
        staleTime: 60_000,
    });

    const conversations = useMemo(() => {
        if (!isSearching) return loaded;
        const known = new Set(loaded.map(({ id }) => id));

        return [...loaded, ...(names.data ?? []).filter(({ id }) => !known.has(id))].filter((conversation) =>
            matchesConversation(conversation, query, translate, locale),
        );
    }, [isSearching, loaded, names.data, query, translate, locale]);
    const messages = isSearching ? found.results : [];
    // `found.query` lags behind what was typed by the pause that spares the server a request per letter.
    const isLooking = names.isLoading || found.isFetching || found.query !== query;

    return {
        query,
        isSearching,
        conversations,
        messages,
        isError: isSearching && found.isError,
        hasNothing: isSearching && !isLooking && !found.isError && conversations.length === 0 && messages.length === 0,
    };
}
