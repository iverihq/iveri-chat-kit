import type { ChatEvent, ChatMessage } from '@iveri/contracts/chat';
import { useState } from 'react';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useAnswerEvent, useCancelEvent } from '../query/index.js';
import {
    describeEventError,
    EVENT_ANSWERS,
    EVENT_STATE_LABEL,
    eventAnswerCount,
    eventState,
    formatScheduledTime,
    reminderText,
    formatNumber,
} from '../util/index.js';

import { ConfirmDialog } from './ConfirmDialog.js';
import { EventAnswersDialog } from './EventAnswersDialog.js';
import { EventDialog } from './EventDialog.js';
import { ClockIcon, EventIcon, PlaceIcon } from './icons.js';
import { MessageText } from './MessageText.js';
import { CARD_WIDTH, cn, FOCUS_RING } from './style.js';

export interface EventCardProps {
    message: ChatMessage & { event: ChatEvent };
}

const TEXT_BUTTON = cn('min-h-6 text-start text-caption font-semibold', FOCUS_RING);

/**
 * An event in a group: what, when by this reader's clock, where, and who is coming. Pressing an answer gives it at once
 * and pressing it again takes it back. What may be done comes from `chat-api` (`canAnswer`, `canEdit`, `canCancel`) and
 * ends when the event starts, which can happen while the card is on screen.
 */
export function EventCard({ message }: Readonly<EventCardProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone } = useChatContext();
    const now = useNow();
    const event = message.event;
    const answer = useAnswerEvent(message.conversationId);
    const cancel = useCancelEvent();
    const [dialog, setDialog] = useState<'answers' | 'edit' | 'cancel' | null>(null);
    const state = eventState(event, now);
    const isAhead = state === 'upcoming';
    const hasAnswers = event.goingCount + event.maybeCount + event.notGoingCount > 0;
    const close = (): void => {
        setDialog(null);
    };

    return (
        <div className={cn('flex flex-col gap-2', CARD_WIDTH)}>
            <p
                className={cn(
                    'flex items-center gap-1.5 text-caption font-semibold',
                    state === 'cancelled' ? 'text-critical' : 'text-chat-muted',
                )}
            >
                <EventIcon className="h-4 w-4" />
                {t(EVENT_STATE_LABEL[state])}
            </p>
            <p
                className={cn(
                    'text-body font-semibold break-words text-chat-ink [overflow-wrap:anywhere]',
                    state === 'cancelled' && 'line-through',
                )}
            >
                {message.body}
            </p>
            <div className="flex flex-col gap-1 text-small text-chat-ink-soft">
                <p className="flex items-start gap-1.5">
                    <ClockIcon className="mt-0.5 h-4 w-4 text-chat-muted" />
                    <time dateTime={event.startsAt} className="min-w-0 font-medium break-words text-chat-ink">
                        {formatScheduledTime(event.startsAt, translate, { locale, timeZone, now })}
                    </time>
                </p>
                {event.place !== null && (
                    <div className="flex items-start gap-1.5">
                        <PlaceIcon className="mt-0.5 h-4 w-4 text-chat-muted" />
                        <MessageText text={event.place} className="min-w-0 text-small text-chat-ink-soft" />
                    </div>
                )}
            </div>
            {event.note !== null && <MessageText text={event.note} className="text-small text-chat-ink-soft" />}
            {isAhead && event.remindMinutesBefore !== null && (
                <p className="text-caption text-chat-muted">
                    {t('chat.event.reminder-set', { when: reminderText(event.remindMinutesBefore, translate) })}
                </p>
            )}
            {state !== 'cancelled' && (
                <div role="group" aria-label={t('chat.event.answers')} className="flex flex-wrap gap-1.5">
                    {EVENT_ANSWERS.map((option) => {
                        const count = eventAnswerCount(event, option.answer);
                        const isMine = event.myAnswer === option.answer;

                        return (
                            <button
                                key={option.answer}
                                type="button"
                                aria-pressed={isMine}
                                aria-label={t('chat.event.answer-with-count', { answer: t(option.labelKey), count })}
                                disabled={!isAhead || !event.canAnswer || answer.isPending}
                                onClick={() => {
                                    answer.mutate({ messageId: message.id, answer: isMine ? null : option.answer });
                                }}
                                className={cn(
                                    'inline-flex min-h-9 flex-auto items-center justify-center gap-1.5 rounded-chat-control border px-2.5 py-1 text-small font-medium transition-colors duration-fast disabled:cursor-default',
                                    isMine
                                        ? 'border-chat-accent bg-chat-accent text-chat-accent-ink'
                                        : 'border-chat-line bg-chat-surface text-chat-ink enabled:hover:border-chat-line-strong',
                                    FOCUS_RING,
                                )}
                            >
                                <span>{t(option.labelKey)}</span>
                                <span className="tabular-nums">{formatNumber(count, locale)}</span>
                            </button>
                        );
                    })}
                </div>
            )}
            {answer.isError && (
                <p role="alert" className="text-caption text-critical">
                    {describeEventError(answer.error, translate)}
                </p>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 empty:hidden">
                {hasAnswers && (
                    <button
                        type="button"
                        onClick={() => {
                            setDialog('answers');
                        }}
                        className={cn(TEXT_BUTTON, 'text-chat-link hover:underline')}
                    >
                        {t('chat.event.see-answers')}
                    </button>
                )}
                {isAhead && event.canEdit && (
                    <button
                        type="button"
                        onClick={() => {
                            setDialog('edit');
                        }}
                        className={cn(TEXT_BUTTON, 'text-chat-muted hover:text-chat-ink')}
                    >
                        {t('chat.event.edit')}
                    </button>
                )}
                {isAhead && event.canCancel && (
                    <button
                        type="button"
                        onClick={() => {
                            setDialog('cancel');
                        }}
                        className={cn(TEXT_BUTTON, 'text-chat-muted hover:text-chat-ink')}
                    >
                        {t('chat.event.cancel')}
                    </button>
                )}
            </div>
            {dialog === 'answers' && <EventAnswersDialog message={message} onClose={close} />}
            {dialog === 'edit' && (
                <EventDialog conversationId={message.conversationId} editing={message} onClose={close} />
            )}
            {dialog === 'cancel' && (
                <ConfirmDialog
                    title={t('chat.event.cancel-title')}
                    body={t('chat.event.cancel-body')}
                    confirmLabel={t('chat.event.cancel')}
                    dismissLabel={t('chat.event.keep')}
                    onConfirm={async () => {
                        await cancel.mutateAsync(message.id);
                    }}
                    onClose={close}
                />
            )}
        </div>
    );
}
