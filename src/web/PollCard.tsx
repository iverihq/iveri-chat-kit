import type { ChatMessage, ChatPoll } from '@iveri/contracts/chat';
import { useState } from 'react';

import { useChatContext, useChatText } from '../provider/index.js';
import { useClosePoll, usePollVoters, useVotePoll } from '../query/index.js';
import { describeError, nextVote, personName, pollShare } from '../util/index.js';

import { ChatAvatar } from './ChatAvatar.js';
import { ChatDialog } from './ChatDialog.js';
import { ConfirmDialog } from './ConfirmDialog.js';
import { CheckIcon } from './icons.js';
import { CARD_WIDTH, cn, FOCUS_RING, QUIET_BUTTON } from './style.js';

export interface PollCardProps {
    message: ChatMessage & { poll: ChatPoll };
    /** Whether this reader may vote here now: the rule that lets them react. */
    canVote: boolean;
}

/**
 * A poll in a group: the question, an answer per row with its share of the voters, and what the poll allows.
 * Choosing an answer votes at once (and again takes it back); several answers toggle where the poll allows them.
 */
export function PollCard({ message, canVote }: Readonly<PollCardProps>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const poll = message.poll;
    const vote = useVotePoll(message.conversationId);
    const close = useClosePoll(message.conversationId);
    const [isShowingVoters, setIsShowingVoters] = useState(false);
    const [isClosing, setIsClosing] = useState(false);
    const isClosed = poll.closedAt !== null;
    const hasVoted = poll.options.some((option) => option.isMine);
    const isOpenToMe = canVote && !isClosed;
    // The bars wait for my own vote, so nobody is steered by the crowd before choosing; a closed poll shows them all.
    const showsResults = hasVoted || isClosed || !canVote;

    return (
        <div className={cn('flex flex-col gap-2', CARD_WIDTH)}>
            <p className="text-caption font-semibold tracking-wide text-chat-faint uppercase">
                {t(isClosed ? 'chat.poll.closed-label' : 'chat.poll.label')}
            </p>
            <p className="text-body font-semibold break-words text-chat-ink [overflow-wrap:anywhere]">{message.body}</p>
            <p className="text-caption text-chat-muted">
                {t(poll.allowsMultiple ? 'chat.poll.choose-several' : 'chat.poll.choose-one')}
                {' · '}
                {t(poll.isAnonymous ? 'chat.poll.anonymous' : 'chat.poll.public')}
            </p>
            <ul className="flex flex-col gap-1.5" aria-label={t('chat.poll.answers')}>
                {poll.options.map((option) => {
                    const share = pollShare(option.voteCount, poll.voterCount);

                    return (
                        <li key={option.index}>
                            <button
                                type="button"
                                role={poll.allowsMultiple ? 'checkbox' : 'radio'}
                                aria-checked={option.isMine}
                                disabled={!isOpenToMe || vote.isPending}
                                aria-label={
                                    showsResults
                                        ? t('chat.poll.answer-with-votes', {
                                              answer: option.text,
                                              count: option.voteCount,
                                              share,
                                          })
                                        : option.text
                                }
                                onClick={() => {
                                    vote.mutate({ messageId: message.id, optionIndexes: nextVote(poll, option.index) });
                                }}
                                className={cn(
                                    'relative flex w-full items-center gap-2 overflow-hidden rounded-chat-control border px-3 py-2 text-start transition-colors duration-fast',
                                    option.isMine
                                        ? 'border-chat-accent bg-chat-surface'
                                        : 'border-chat-line bg-chat-surface hover:border-chat-line-strong',
                                    'disabled:cursor-default',
                                    FOCUS_RING,
                                )}
                            >
                                {showsResults && (
                                    <span
                                        aria-hidden="true"
                                        className="absolute inset-y-0 start-0 bg-chat-accent-soft transition-[width] duration-normal"
                                        style={{ width: `${share}%` }}
                                    />
                                )}
                                <span
                                    aria-hidden="true"
                                    className={cn(
                                        'relative flex h-4.5 w-4.5 shrink-0 items-center justify-center border',
                                        poll.allowsMultiple ? 'rounded-[4px]' : 'rounded-full',
                                        option.isMine
                                            ? 'border-chat-accent bg-chat-accent text-chat-accent-ink'
                                            : 'border-chat-line-strong',
                                    )}
                                >
                                    {option.isMine && <CheckIcon className="h-3 w-3" />}
                                </span>
                                <span className="relative min-w-0 flex-1 text-small break-words text-chat-ink [overflow-wrap:anywhere]">
                                    {option.text}
                                </span>
                                {showsResults && (
                                    <span className="relative shrink-0 text-caption font-semibold text-chat-ink-soft tabular-nums">
                                        {share}%
                                    </span>
                                )}
                            </button>
                        </li>
                    );
                })}
            </ul>
            {vote.isError && (
                <p role="alert" className="text-caption text-critical">
                    {describeError(vote.error, translate)}
                </p>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-caption text-chat-muted">
                    {t('chat.poll.voters', { count: poll.voterCount })}
                </span>
                {!poll.isAnonymous && poll.voterCount > 0 && (
                    <button
                        type="button"
                        onClick={() => {
                            setIsShowingVoters(true);
                        }}
                        className={cn('text-caption font-semibold text-chat-link hover:underline', FOCUS_RING)}
                    >
                        {t('chat.poll.see-votes')}
                    </button>
                )}
                {poll.canClose && (
                    <button
                        type="button"
                        onClick={() => {
                            setIsClosing(true);
                        }}
                        className={cn('text-caption font-semibold text-chat-muted hover:text-chat-ink', FOCUS_RING)}
                    >
                        {t('chat.poll.close')}
                    </button>
                )}
            </div>
            {isShowingVoters && (
                <PollVotersDialog
                    message={message}
                    onClose={() => {
                        setIsShowingVoters(false);
                    }}
                />
            )}
            {isClosing && (
                <ConfirmDialog
                    title={t('chat.poll.close-title')}
                    body={t('chat.poll.close-body')}
                    confirmLabel={t('chat.poll.close')}
                    tone="default"
                    onConfirm={async () => {
                        await close.mutateAsync(message.id);
                    }}
                    onClose={() => {
                        setIsClosing(false);
                    }}
                />
            )}
        </div>
    );
}

function PollVotersDialog({
    message,
    onClose,
}: Readonly<{ message: ChatMessage & { poll: ChatPoll }; onClose: () => void }>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const voters = usePollVoters(message.id, true);

    return (
        <ChatDialog
            title={t('chat.poll.votes-title')}
            onClose={onClose}
            footer={
                <button type="button" className={QUIET_BUTTON} onClick={onClose}>
                    {t('chat.common.close')}
                </button>
            }
        >
            <p className="mb-3 text-body font-semibold break-words text-chat-ink">{message.body}</p>
            {voters.isError && (
                <p role="alert" className="text-small text-critical">
                    {describeError(voters.error, translate)}
                </p>
            )}
            <div className="flex flex-col gap-4">
                {message.poll.options.map((option) => {
                    const people = voters.data?.options.find((entry) => entry.index === option.index)?.voters ?? [];

                    return (
                        <section key={option.index} aria-label={option.text}>
                            <h3 className="flex items-baseline justify-between gap-3 text-small font-semibold text-chat-ink">
                                <span className="min-w-0 break-words">{option.text}</span>
                                <span className="shrink-0 text-caption text-chat-muted tabular-nums">
                                    {t('chat.poll.vote-count', { count: option.voteCount })}
                                </span>
                            </h3>
                            {people.length === 0 ? (
                                <p className="pt-1 text-caption text-chat-faint">{t('chat.poll.no-votes')}</p>
                            ) : (
                                <ul className="flex flex-col gap-1 pt-1.5">
                                    {people.map((person) => (
                                        <li key={person.userId} className="flex items-center gap-2.5">
                                            <ChatAvatar
                                                name={personName(person, translate)}
                                                image={person.avatar}
                                                size="xs"
                                            />
                                            <span className="truncate text-small text-chat-ink-soft">
                                                {personName(person, translate)}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>
                    );
                })}
            </div>
        </ChatDialog>
    );
}
