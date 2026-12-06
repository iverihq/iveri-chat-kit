import type { Nullable, UUID } from '@iveri/contracts';
import { useEffect, useRef, useState } from 'react';

import { useChatText } from '../provider/index.js';
import { useConversationSearch } from '../query/index.js';
import { conversationSearchPosition, stepConversationSearch } from '../util/index.js';

import { ArrowDownIcon, CloseIcon, SearchIcon } from './icons.js';
import { cn, ICON_BUTTON } from './style.js';

export interface ThreadSearchBarProps {
    conversationId: UUID;
    /** Brings a match's message on screen; the thread loads older messages on the way. */
    onJumpTo: (seq: number) => void;
    onClose: () => void;
}

/**
 * "Search in this conversation", under the thread's header: the match on screen and its place counted from the
 * newest, and steps up the thread (earlier) and down it (later). Enter goes to the earlier match, Shift+Enter to
 * the later one, Escape closes.
 */
export function ThreadSearchBar({
    conversationId,
    onJumpTo,
    onClose,
}: Readonly<ThreadSearchBarProps>): React.JSX.Element {
    const t = useChatText();
    const [input, setInput] = useState('');
    const [chosen, setChosen] = useState<Nullable<UUID>>(null);
    const search = useConversationSearch(conversationId, input);
    const field = useRef<HTMLInputElement>(null);
    // The bar opens because somebody asked to type into it.
    useEffect(() => {
        field.current?.focus();
    }, []);
    const { hit, position, count } = conversationSearchPosition(search.results, chosen);
    const older = stepConversationSearch(search.results, hit?.messageId ?? null, 'older');
    const newer = stepConversationSearch(search.results, hit?.messageId ?? null, 'newer');

    // The latest jump, read by the effect so it runs when the match changes, not when the thread re-renders.
    const jumpRef = useRef(onJumpTo);
    useEffect(() => {
        jumpRef.current = onJumpTo;
    }, [onJumpTo]);
    const seq = hit?.seq ?? null;
    useEffect(() => {
        if (seq !== null) jumpRef.current(seq);
    }, [seq]);

    const status = !search.isActive
        ? null
        : search.isError
          ? t('chat.thread.search.error')
          : count === 0
            ? search.isFetching
                ? null
                : t('chat.thread.search.none')
            : t('chat.thread.search.position', { index: position, count });

    return (
        <div
            role="search"
            className="flex items-center gap-1 border-b border-chat-line bg-chat-surface px-2 py-1.5 sm:gap-2 sm:px-4"
        >
            <label
                className={cn(
                    'flex min-w-24 flex-1 items-center gap-2 rounded-chat-control bg-chat-canvas px-2.5',
                    'focus-within:ring-2 focus-within:ring-chat-accent',
                )}
            >
                <span className="shrink-0 text-chat-muted">
                    <SearchIcon />
                </span>
                <input
                    ref={field}
                    type="search"
                    value={input}
                    aria-label={t('chat.thread.search.open')}
                    placeholder={t('chat.thread.search.placeholder')}
                    onChange={(event) => {
                        setInput(event.target.value);
                        setChosen(null);
                    }}
                    onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                            event.preventDefault();
                            onClose();
                        } else if (event.key === 'Enter') {
                            event.preventDefault();
                            const next = event.shiftKey ? newer : older;
                            if (next !== null) setChosen(next);
                        }
                    }}
                    className="min-w-0 flex-1 bg-transparent py-2 text-body text-chat-ink outline-none placeholder:text-chat-muted [&::-webkit-search-cancel-button]:appearance-none"
                />
            </label>
            {status !== null && (
                // A sentence ("No messages match.") wraps inside at most 45% of the bar rather than squeezing the field away.
                <span
                    role="status"
                    className="max-w-[45%] min-w-0 px-1 text-end text-caption leading-tight text-chat-muted tabular-nums"
                >
                    {status}
                </span>
            )}
            <button
                type="button"
                aria-label={t('chat.thread.search.older')}
                disabled={older === null}
                onClick={() => {
                    setChosen(older);
                }}
                className={cn(ICON_BUTTON, 'disabled:opacity-40')}
            >
                <ArrowDownIcon className="rotate-180" />
            </button>
            <button
                type="button"
                aria-label={t('chat.thread.search.newer')}
                disabled={newer === null}
                onClick={() => {
                    setChosen(newer);
                }}
                className={cn(ICON_BUTTON, 'disabled:opacity-40')}
            >
                <ArrowDownIcon />
            </button>
            <button type="button" aria-label={t('chat.thread.search.close')} onClick={onClose} className={ICON_BUTTON}>
                <CloseIcon />
            </button>
        </div>
    );
}
