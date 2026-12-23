import type { ChatReminder } from '@iveri/contracts/chat';
import { useState } from 'react';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useReminders, useSetReminder } from '../query/index.js';
import {
    describeReminderError,
    formatScheduledTime,
    isReminderDue,
    starredExcerpt,
    starredHeading,
} from '../util/index.js';

import { BellIcon } from './icons.js';
import { ReminderDialog } from './ReminderDialog.js';
import { cn, FOCUS_RING, QUIET_BUTTON } from './style.js';

export interface ReminderListProps {
    onOpen: (entry: ChatReminder) => void;
}

function ReminderRow({
    entry,
    now,
    onOpen,
}: Readonly<{ entry: ChatReminder; now: Date; onOpen: (entry: ChatReminder) => void }>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone } = useChatContext();
    const done = useSetReminder();
    const [isChoosing, setIsChoosing] = useState(false);
    const isDue = isReminderDue(entry, now);
    const excerpt = starredExcerpt(entry, translate);

    return (
        <li className={cn('flex flex-col gap-1.5 rounded-chat-card', isDue && 'bg-chat-accent-soft')}>
            <button
                type="button"
                onClick={() => {
                    onOpen(entry);
                }}
                className={cn(
                    'flex w-full min-w-0 flex-col gap-0.5 rounded-chat-card px-3 pt-2 text-start',
                    FOCUS_RING,
                )}
            >
                <span
                    className={cn(
                        'flex items-center gap-1.5 text-caption font-semibold',
                        isDue ? 'text-chat-accent' : 'text-chat-muted',
                    )}
                >
                    <BellIcon className="h-3.5 w-3.5 shrink-0" />
                    <time dateTime={entry.remindAt}>
                        {formatScheduledTime(entry.remindAt, translate, { locale, timeZone, now })}
                    </time>
                </span>
                <span className="max-w-full truncate text-label font-semibold text-chat-ink">
                    {starredHeading(entry, translate).title}
                </span>
                <span className="line-clamp-2 text-small break-words text-chat-ink-soft">{excerpt}</span>
            </button>
            <div className="flex flex-wrap gap-x-3 px-3 pb-1.5">
                <button
                    type="button"
                    disabled={done.isPending}
                    onClick={() => {
                        done.mutate({ messageId: entry.messageId, remindAt: null });
                    }}
                    className={cn('min-h-9 text-small font-semibold text-chat-link hover:underline', FOCUS_RING)}
                >
                    {t(isDue ? 'chat.reminder.done' : 'chat.reminder.remove')}
                </button>
                <button
                    type="button"
                    onClick={() => {
                        setIsChoosing(true);
                    }}
                    className={cn('min-h-9 text-small font-semibold text-chat-muted hover:text-chat-ink', FOCUS_RING)}
                >
                    {t(isDue ? 'chat.reminder.put-off' : 'chat.action.change-reminder')}
                </button>
            </div>
            {done.isError && (
                <p role="alert" className="px-3 pb-2 text-caption text-critical">
                    {describeReminderError(done.error, translate)}
                </p>
            )}
            {isChoosing && (
                <ReminderDialog
                    messageId={entry.messageId}
                    excerpt={excerpt}
                    remindAt={entry.remindAt}
                    onClose={() => {
                        setIsChoosing(false);
                    }}
                />
            )}
        </li>
    );
}

/**
 * The messages I asked to be reminded about: those whose time has come first, each of which I say is done or put off,
 * then the soonest. Pressing one opens its conversation at the message, which by itself ends nothing.
 */
export function ReminderList({ onOpen }: Readonly<ReminderListProps>): React.JSX.Element {
    const t = useChatText();
    const now = useNow();
    const reminders = useReminders();

    if (reminders.isError) {
        return (
            <div role="alert" className="flex flex-col items-center gap-3 px-6 py-12 text-center">
                <p className="text-body text-chat-ink-soft">{t('chat.reminder.list-failed')}</p>
                <button
                    type="button"
                    className={QUIET_BUTTON}
                    onClick={() => {
                        void reminders.refetch();
                    }}
                >
                    {t('chat.common.retry')}
                </button>
            </div>
        );
    }

    if (reminders.data === undefined) {
        return <p className="px-6 py-10 text-center text-small text-chat-muted">{t('chat.common.loading')}</p>;
    }

    if (reminders.data.reminders.length === 0) {
        return (
            <div className="flex flex-col items-center px-8 py-14 text-center">
                <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-chat-accent-soft text-chat-accent">
                    <BellIcon />
                </span>
                <p className="font-chat-display text-h3 font-semibold text-chat-ink">{t('chat.reminder.mine-empty')}</p>
                <p className="mt-1 max-w-xs text-small text-chat-muted">{t('chat.reminder.mine-empty-hint')}</p>
            </div>
        );
    }

    return (
        <ul className="flex flex-col gap-1 px-2 py-2">
            {reminders.data.reminders.map((entry) => (
                <ReminderRow key={entry.messageId} entry={entry} now={now} onOpen={onOpen} />
            ))}
        </ul>
    );
}

export interface DueRemindersBarProps {
    /** Opens my reminders. */
    onOpen: () => void;
}

/** Over my conversations while a reminder's time has come and I have not said it is done. Nothing otherwise. */
export function DueRemindersBar({ onOpen }: Readonly<DueRemindersBarProps>): React.JSX.Element | null {
    const t = useChatText();
    const { translate } = useChatContext();
    const now = useNow();
    const reminders = useReminders();
    const due = (reminders.data?.reminders ?? []).filter((entry) => isReminderDue(entry, now));

    if (due.length === 0) return null;

    return (
        <button
            type="button"
            onClick={onOpen}
            className={cn(
                'flex w-full items-center gap-2.5 rounded-chat-control bg-chat-accent-soft px-3 py-2 text-start',
                FOCUS_RING,
            )}
        >
            <BellIcon className="h-4.5 w-4.5 shrink-0 text-chat-accent" />
            <span className="flex min-w-0 flex-col">
                <span className="text-small font-semibold text-chat-ink">
                    {t('chat.reminder.due', { count: due.length })}
                </span>
                <span className="truncate text-caption text-chat-ink-soft">{starredExcerpt(due[0], translate)}</span>
            </span>
        </button>
    );
}
