import type { Maybe, UUID } from '@iveri/contracts';
import type { ChatEventEntry } from '@iveri/contracts/chat';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useEvents } from '../query/index.js';
import {
    conversationHeading,
    EVENT_ANSWERS,
    EVENT_STATE_LABEL,
    eventState,
    formatScheduledTime,
} from '../util/index.js';

import { EventIcon } from './icons.js';
import { cn, FOCUS_RING, QUIET_BUTTON } from './style.js';

export interface EventListProps {
    /** One group's events; mine from every group without it. */
    conversationId?: Maybe<UUID>;
    /** Opens the conversation at the event. Without it the list is only read. */
    onOpen?: (entry: ChatEventEntry) => void;
}

function EventRow({
    entry,
    isMine,
    onOpen,
}: Readonly<{ entry: ChatEventEntry; isMine: boolean } & Pick<EventListProps, 'onOpen'>>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone } = useChatContext();
    const now = useNow();
    const state = eventState(entry.event, now);
    const answer = EVENT_ANSWERS.find((option) => option.answer === entry.event.myAnswer);

    return (
        <li>
            <button
                type="button"
                disabled={onOpen === undefined}
                onClick={() => {
                    onOpen?.(entry);
                }}
                className={cn(
                    'flex w-full flex-col gap-0.5 rounded-chat-card px-3 py-2 text-start transition-colors duration-fast enabled:hover:bg-chat-raised',
                    FOCUS_RING,
                )}
            >
                <span
                    className={cn(
                        'line-clamp-2 text-label font-semibold break-words text-chat-ink',
                        state === 'cancelled' && 'line-through',
                    )}
                >
                    {entry.title}
                </span>
                <span className="text-small text-chat-ink-soft">
                    {formatScheduledTime(entry.event.startsAt, translate, { locale, timeZone, now })}
                </span>
                {isMine && (
                    <span className="truncate text-caption text-chat-muted">
                        {conversationHeading(entry.conversation, translate).title}
                    </span>
                )}
                <span className={cn('text-caption', state === 'cancelled' ? 'text-critical' : 'text-chat-muted')}>
                    {state === 'upcoming'
                        ? t(answer?.labelKey ?? 'chat.event.not-answered')
                        : t(EVENT_STATE_LABEL[state])}
                </span>
            </button>
        </li>
    );
}

/** Events still to come, soonest first: one group's, or mine from every group. Pressing one opens it in its thread. */
export function EventList({ conversationId, onOpen }: Readonly<EventListProps>): React.JSX.Element {
    const t = useChatText();
    const events = useEvents(conversationId);
    const isMine = conversationId === null || conversationId === undefined;

    if (events.isError) {
        return (
            <div role="alert" className="flex flex-col items-center gap-3 px-6 py-6 text-center">
                <p className="text-small text-chat-ink-soft">{t('chat.event.list-failed')}</p>
                <button
                    type="button"
                    className={QUIET_BUTTON}
                    onClick={() => {
                        void events.refetch();
                    }}
                >
                    {t('chat.common.retry')}
                </button>
            </div>
        );
    }

    if (events.data === undefined) {
        return <p className="px-3 py-4 text-small text-chat-muted">{t('chat.common.loading')}</p>;
    }

    if (events.data.events.length === 0) {
        return isMine ? (
            <div className="flex flex-col items-center px-8 py-14 text-center">
                <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-chat-accent-soft text-chat-accent">
                    <EventIcon />
                </span>
                <p className="font-chat-display text-h3 font-semibold text-chat-ink">{t('chat.event.mine-empty')}</p>
                <p className="mt-1 max-w-xs text-small text-chat-muted">{t('chat.event.mine-empty-hint')}</p>
            </div>
        ) : (
            <p className="text-small text-chat-muted">{t('chat.event.group-empty')}</p>
        );
    }

    return (
        <ul className="flex flex-col gap-0.5">
            {events.data.events.map((entry) => (
                <EventRow key={entry.messageId} entry={entry} isMine={isMine} onOpen={onOpen} />
            ))}
        </ul>
    );
}
