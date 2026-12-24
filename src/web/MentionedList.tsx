import type { Maybe } from '@iveri/contracts';
import type { ChatMentionedMessage } from '@iveri/contracts/chat';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useMentionedMessages } from '../query/index.js';
import { formatInboxTime, starredExcerpt, starredHeading } from '../util/index.js';

import { AtIcon } from './icons.js';
import { cn, FOCUS_RING, LABEL_BADGE, LABEL_ROW, NAME_BESIDE_LABEL, QUIET_BUTTON } from './style.js';

export interface MentionedListProps {
    onOpen: (entry: ChatMentionedMessage) => void;
    /** Only in this product's conversations, the name the inbox it sits in was narrowed with. Absent: every one. */
    product?: Maybe<string>;
}

function MentionedRow({
    entry,
    onOpen,
}: Readonly<{ entry: ChatMentionedMessage; onOpen: (entry: ChatMentionedMessage) => void }>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone } = useChatContext();
    const now = useNow();
    const heading = starredHeading(entry, translate);

    return (
        <li>
            <button
                type="button"
                onClick={() => {
                    onOpen(entry);
                }}
                className={cn(
                    'flex w-full min-w-0 flex-col gap-0.5 rounded-chat-card px-3 py-2 text-start hover:bg-chat-raised',
                    FOCUS_RING,
                )}
            >
                <span className="flex w-full min-w-0 items-baseline gap-2 overflow-hidden">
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
                    <span
                        className={cn(
                            'ms-auto shrink-0 text-caption tabular-nums',
                            entry.isUnread ? 'font-semibold text-chat-accent' : 'text-chat-faint',
                        )}
                    >
                        {formatInboxTime(entry.sentAt, translate, { locale, timeZone, now })}
                    </span>
                </span>
                {heading.subtitle !== null && (
                    <span className="w-full truncate text-caption text-chat-muted">{heading.subtitle}</span>
                )}
                <span className="flex w-full min-w-0 items-start gap-2">
                    <span
                        className={cn(
                            'line-clamp-2 min-w-0 flex-1 text-small [overflow-wrap:anywhere]',
                            entry.isUnread ? 'text-chat-ink-soft' : 'text-chat-muted',
                        )}
                    >
                        {starredExcerpt(entry, translate)}
                    </span>
                    {entry.isUnread && (
                        <span
                            title={t('chat.mentions.unread')}
                            className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-chat-accent"
                        >
                            <span className="sr-only">{t('chat.mentions.unread')}</span>
                        </span>
                    )}
                </span>
            </button>
        </li>
    );
}

/**
 * The messages that name me, newest first, from every conversation of the product the inbox shows (or every
 * conversation), those I have not read yet marked. Pressing one opens its conversation at it.
 */
export function MentionedList({ onOpen, product }: Readonly<MentionedListProps>): React.JSX.Element {
    const t = useChatText();
    const mentioned = useMentionedMessages({ product });

    if (mentioned.isLoading) {
        return <p className="px-6 py-10 text-center text-small text-chat-muted">{t('chat.common.loading')}</p>;
    }

    // What is already listed stays when a refresh cannot get through.
    if (mentioned.isError && mentioned.messages.length === 0) {
        return (
            <div role="alert" className="flex flex-col items-center gap-3 px-6 py-12 text-center">
                <p className="text-body text-chat-ink-soft">{t('chat.mentions.failed')}</p>
                <button type="button" className={QUIET_BUTTON} onClick={mentioned.refetch}>
                    {t('chat.common.retry')}
                </button>
            </div>
        );
    }

    if (mentioned.messages.length === 0) {
        return (
            <div className="flex flex-col items-center px-8 py-14 text-center">
                <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-chat-accent-soft text-chat-accent">
                    <AtIcon />
                </span>
                <p className="font-chat-display text-h3 font-semibold text-chat-ink">{t('chat.mentions.empty')}</p>
                <p className="mt-1 max-w-xs text-small text-chat-muted">{t('chat.mentions.empty-hint')}</p>
            </div>
        );
    }

    return (
        <div className="px-2 py-2">
            <ul className="flex flex-col gap-0.5">
                {mentioned.messages.map((entry) => (
                    <MentionedRow key={entry.messageId} entry={entry} onOpen={onOpen} />
                ))}
            </ul>
            {mentioned.hasMore && (
                <div className="flex justify-center py-3">
                    <button
                        type="button"
                        className={QUIET_BUTTON}
                        disabled={mentioned.isLoadingMore}
                        onClick={mentioned.loadMore}
                    >
                        {mentioned.isLoadingMore ? t('chat.common.loading') : t('chat.common.show-more')}
                    </button>
                </div>
            )}
        </div>
    );
}
