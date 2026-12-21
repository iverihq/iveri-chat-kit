import type { UUID } from '@iveri/contracts';
import type { ChatConversation, ChatScheduledMessage } from '@iveri/contracts/chat';
import { useState } from 'react';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useCancelScheduledMessage, useScheduledMessages, useSendScheduledNow } from '../query/index.js';
import {
    describeError,
    formatScheduledTime,
    isFailedSchedule,
    scheduledCounts,
    scheduledFailureText,
} from '../util/index.js';

import { ChatDialog } from './ChatDialog.js';
import { ConfirmDialog } from './ConfirmDialog.js';
import { AlertIcon, ClockIcon } from './icons.js';
import { ScheduleDialog } from './ScheduleDialog.js';
import { cn, FOCUS_RING, QUIET_BUTTON } from './style.js';

const SMALL_BUTTON = cn(QUIET_BUTTON, 'min-h-9 px-3 text-small');

function ScheduledRow({
    message,
    conversationId,
    canSend,
    onEdit,
    onDelete,
}: Readonly<{
    message: ChatScheduledMessage;
    conversationId: UUID;
    canSend: boolean;
    onEdit: () => void;
    onDelete: () => void;
}>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone } = useChatContext();
    const now = useNow();
    const sendNow = useSendScheduledNow(conversationId);
    const hasFailed = isFailedSchedule(message);

    return (
        <li
            className={cn(
                'flex flex-col gap-2 rounded-chat-card border p-3',
                hasFailed ? 'border-critical/40 bg-critical-soft/40' : 'border-chat-line bg-chat-canvas',
            )}
        >
            <span className="flex flex-wrap items-center gap-x-2 text-caption">
                {hasFailed ? (
                    <span className="flex items-center gap-1 font-semibold text-critical">
                        <AlertIcon className="h-4 w-4" />
                        {t('chat.schedule.not-sent')}
                    </span>
                ) : (
                    <ClockIcon className="h-4 w-4 text-chat-accent" />
                )}
                <time dateTime={message.sendAt} className="font-medium text-chat-ink-soft tabular-nums">
                    {formatScheduledTime(message.sendAt, translate, { locale, timeZone, now })}
                </time>
            </span>
            <p className="line-clamp-6 text-body break-words whitespace-pre-wrap text-chat-ink">{message.body}</p>
            {hasFailed && <p className="text-small text-chat-ink-soft">{scheduledFailureText(message, translate)}</p>}
            {sendNow.isError && (
                <p role="alert" className="text-small text-critical">
                    {describeError(sendNow.error, translate)}
                </p>
            )}
            <span className="flex flex-wrap gap-2">
                {canSend && (
                    <>
                        <button
                            type="button"
                            className={SMALL_BUTTON}
                            disabled={sendNow.isPending}
                            onClick={() => {
                                sendNow.mutate(message.id);
                            }}
                        >
                            {t('chat.schedule.send-now')}
                        </button>
                        <button type="button" className={SMALL_BUTTON} onClick={onEdit}>
                            {t(hasFailed ? 'chat.schedule.new-time' : 'chat.schedule.edit')}
                        </button>
                    </>
                )}
                <button type="button" className={cn(SMALL_BUTTON, 'text-critical')} onClick={onDelete}>
                    {t('chat.schedule.delete')}
                </button>
            </span>
        </li>
    );
}

function ScheduledListDialog({
    conversation,
    onClose,
}: Readonly<{ conversation: ChatConversation; onClose: () => void }>): React.JSX.Element {
    const t = useChatText();
    const scheduled = useScheduledMessages(conversation.id);
    const cancel = useCancelScheduledMessage(conversation.id);
    const [open, setOpen] = useState<{ type: 'edit' | 'delete'; message: ChatScheduledMessage } | null>(null);
    const messages = scheduled.data?.messages ?? [];
    const closeInner = (): void => {
        setOpen(null);
    };

    return (
        <>
            <ChatDialog title={t('chat.schedule.list-title')} onClose={onClose}>
                {scheduled.isPending && (
                    <p role="status" className="py-6 text-center text-small text-chat-muted">
                        {t('chat.common.loading')}
                    </p>
                )}
                {scheduled.isError && messages.length === 0 && (
                    <div role="alert" className="flex flex-col items-center gap-3 py-6 text-center">
                        <p className="text-small text-chat-ink-soft">{t('chat.schedule.list-failed')}</p>
                        <button type="button" className={QUIET_BUTTON} onClick={() => void scheduled.refetch()}>
                            {t('chat.common.retry')}
                        </button>
                    </div>
                )}
                {scheduled.isSuccess && messages.length === 0 && (
                    <p className="py-6 text-center text-small text-chat-muted">{t('chat.schedule.list-empty')}</p>
                )}
                <ul className="flex flex-col gap-2">
                    {messages.map((message) => (
                        <ScheduledRow
                            key={message.id}
                            message={message}
                            conversationId={conversation.id}
                            canSend={conversation.canSend}
                            onEdit={() => {
                                setOpen({ type: 'edit', message });
                            }}
                            onDelete={() => {
                                setOpen({ type: 'delete', message });
                            }}
                        />
                    ))}
                </ul>
            </ChatDialog>
            {open?.type === 'edit' && (
                <ScheduleDialog conversationId={conversation.id} editing={open.message} onClose={closeInner} />
            )}
            {open?.type === 'delete' && (
                <ConfirmDialog
                    title={t('chat.schedule.delete-title')}
                    body={t('chat.schedule.delete-body')}
                    confirmLabel={t('chat.schedule.delete')}
                    onConfirm={() => cancel.mutateAsync(open.message.id)}
                    onClose={closeInner}
                />
            )}
        </>
    );
}

/**
 * Over the composer: how many of my messages wait to go out here, or that some did not, which comes first because it
 * is the one that needs something of me. Behind it, the list. It stands over a closed composer too, since a
 * conversation that closed is exactly where one could not go out.
 */
export function ScheduledBar({ conversation }: Readonly<{ conversation: ChatConversation }>): React.JSX.Element | null {
    const t = useChatText();
    const { allowScheduledMessages } = useChatContext();
    const [isOpen, setIsOpen] = useState(false);
    const { waiting, failed } = scheduledCounts(conversation);

    if (!allowScheduledMessages || (waiting + failed === 0 && !isOpen)) return null;

    return (
        <>
            <div role="status">
                {waiting + failed > 0 && (
                    <button
                        type="button"
                        aria-haspopup="dialog"
                        onClick={() => {
                            setIsOpen(true);
                        }}
                        className={cn(
                            'flex min-h-10 w-full items-center gap-2 border-t px-4 py-2 text-start text-small font-medium transition-colors duration-fast',
                            failed > 0
                                ? 'border-critical/30 bg-critical-soft text-critical'
                                : 'border-chat-line bg-chat-surface text-chat-accent hover:bg-chat-raised',
                            FOCUS_RING,
                            'focus-visible:ring-inset focus-visible:ring-offset-0',
                        )}
                    >
                        {failed > 0 ? (
                            <AlertIcon className="h-4.5 w-4.5 shrink-0" />
                        ) : (
                            <ClockIcon className="h-4.5 w-4.5 shrink-0" />
                        )}
                        <span className="min-w-0 break-words">
                            {failed > 0
                                ? t('chat.schedule.bar-failed', { count: failed })
                                : t('chat.schedule.bar', { count: waiting })}
                        </span>
                    </button>
                )}
            </div>
            {isOpen && (
                <ScheduledListDialog
                    conversation={conversation}
                    onClose={() => {
                        setIsOpen(false);
                    }}
                />
            )}
        </>
    );
}
