import type { Maybe } from '@iveri/contracts';
import type { ChatStarredMessage } from '@iveri/contracts/chat';
import { useState } from 'react';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useStarMessage, useStarredMessages } from '../query/index.js';
import { formatInboxTime, starredExcerpt, starredHeading } from '../util/index.js';

import { StarFilledIcon } from './icons.js';
import { cn, FOCUS_RING, ICON_BUTTON, LABEL_BADGE, LABEL_ROW, NAME_BESIDE_LABEL, QUIET_BUTTON } from './style.js';

export interface StarredListProps {
    onOpen: (entry: ChatStarredMessage) => void;
    /** Only this product's stars, the name the inbox it sits in was narrowed with. Absent: every conversation. */
    product?: Maybe<string>;
}

function StarredRow({
    entry,
    onOpen,
}: Readonly<{ entry: ChatStarredMessage; onOpen: (entry: ChatStarredMessage) => void }>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone } = useChatContext();
    const now = useNow();
    const unstar = useStarMessage(entry.conversationId);
    const [failed, setFailed] = useState(false);
    const heading = starredHeading(entry, translate);

    return (
        <li className="flex items-start gap-1 rounded-chat-card hover:bg-chat-raised">
            <button
                type="button"
                onClick={() => {
                    onOpen(entry);
                }}
                className={cn(
                    'flex min-w-0 flex-1 flex-col gap-0.5 rounded-chat-card px-3 py-2 text-start',
                    FOCUS_RING,
                )}
            >
                <span className="flex min-w-0 items-baseline gap-2 overflow-hidden">
                    <span className={cn(LABEL_ROW, 'flex-1 items-baseline')}>
                        <span className={cn('truncate text-label font-semibold text-chat-ink', NAME_BESIDE_LABEL)}>
                            {heading.title}
                        </span>
                        {heading.label !== null && (
                            <span title={heading.label} className={cn(LABEL_BADGE, 'text-caption text-chat-muted')}>
                                {heading.label}
                            </span>
                        )}
                    </span>
                    <span className="ms-auto shrink-0 text-caption text-chat-faint tabular-nums">
                        {formatInboxTime(entry.sentAt, translate, { locale, timeZone, now })}
                    </span>
                </span>
                {heading.subtitle !== null && (
                    <span className="truncate text-caption text-chat-muted">{heading.subtitle}</span>
                )}
                <span className="line-clamp-2 text-small break-words text-chat-muted">
                    {starredExcerpt(entry, translate)}
                </span>
                {failed && (
                    <span role="alert" className="text-caption text-critical">
                        {t('chat.starred.unstar-failed')}
                    </span>
                )}
            </button>
            <button
                type="button"
                aria-label={t('chat.action.unstar')}
                title={t('chat.action.unstar')}
                disabled={unstar.isPending}
                onClick={() => {
                    setFailed(false);
                    unstar.mutate(
                        { messageId: entry.messageId, starred: false },
                        {
                            onError: () => {
                                setFailed(true);
                            },
                        },
                    );
                }}
                className={cn(ICON_BUTTON, 'mt-1.5 me-1 h-8 w-8 text-chat-accent')}
            >
                <StarFilledIcon className="h-4 w-4" />
            </button>
        </li>
    );
}

/**
 * The messages I starred, most recently starred first, from every conversation of the product the inbox shows (or
 * every conversation). Each is named as its inbox row is. Pressing one opens its conversation at it; the star beside
 * it takes it off the list.
 */
export function StarredList({ onOpen, product }: Readonly<StarredListProps>): React.JSX.Element {
    const t = useChatText();
    const starred = useStarredMessages({ product });

    if (starred.isLoading) {
        return <p className="px-6 py-10 text-center text-small text-chat-muted">{t('chat.common.loading')}</p>;
    }

    if (starred.isError) {
        return (
            <div role="alert" className="flex flex-col items-center gap-3 px-6 py-12 text-center">
                <p className="text-body text-chat-ink-soft">{t('chat.starred.failed')}</p>
                <button type="button" className={QUIET_BUTTON} onClick={starred.refetch}>
                    {t('chat.common.retry')}
                </button>
            </div>
        );
    }

    if (starred.messages.length === 0) {
        return (
            <div className="flex flex-col items-center px-8 py-14 text-center">
                <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-chat-accent-soft text-chat-accent">
                    <StarFilledIcon />
                </span>
                <p className="font-chat-display text-h3 font-semibold text-chat-ink">{t('chat.starred.empty')}</p>
                <p className="mt-1 max-w-xs text-small text-chat-muted">{t('chat.starred.empty-hint')}</p>
            </div>
        );
    }

    return (
        <div className="px-2 py-2">
            <ul className="flex flex-col gap-0.5">
                {starred.messages.map((entry) => (
                    <StarredRow key={entry.messageId} entry={entry} onOpen={onOpen} />
                ))}
            </ul>
            {starred.hasMore && (
                <div className="flex justify-center py-3">
                    <button
                        type="button"
                        className={QUIET_BUTTON}
                        disabled={starred.isLoadingMore}
                        onClick={starred.loadMore}
                    >
                        {starred.isLoadingMore ? t('chat.common.loading') : t('chat.common.show-more')}
                    </button>
                </div>
            )}
        </div>
    );
}
