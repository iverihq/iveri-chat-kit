import type { UUID } from '@iveri/contracts';
import {
    CHAT_POLL_MAX_OPTIONS,
    CHAT_POLL_MIN_OPTIONS,
    CHAT_POLL_OPTION_MAX_LENGTH,
    CHAT_POLL_QUESTION_MAX_LENGTH,
} from '@iveri/contracts/chat';
import { useId, useState } from 'react';

import { createClientMessageId } from '../client/index.js';
import { useChatContext, useChatText } from '../provider/index.js';
import { useSendPoll } from '../query/index.js';
import { describeError, pollDraftAnswers, pollDraftProblem } from '../util/index.js';

import { ChatDialog } from './ChatDialog.js';
import { CloseIcon, PlusIcon } from './icons.js';
import { cn, FOCUS_RING, ICON_BUTTON, PRIMARY_BUTTON, QUIET_BUTTON, TEXT_INPUT } from './style.js';

interface DraftAnswer {
    /** Kept across edits so a field keeps its focus when one above it is removed. */
    key: string;
    text: string;
}

const newAnswer = (): DraftAnswer => ({ key: createClientMessageId(), text: '' });

export interface CreatePollDialogProps {
    conversationId: UUID;
    onClose: () => void;
}

/**
 * Writing a poll for a group: a question, two to ten answers, and two choices made once (several answers, and whether
 * the group sees who chose what). Anonymous unless asked otherwise, since a vote is easier to give that way.
 */
export function CreatePollDialog({ conversationId, onClose }: Readonly<CreatePollDialogProps>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const send = useSendPoll(conversationId);
    const questionId = useId();
    const [question, setQuestion] = useState('');
    const [answers, setAnswers] = useState<DraftAnswer[]>(() => [newAnswer(), newAnswer()]);
    const [allowsMultiple, setAllowsMultiple] = useState(false);
    const [showsVoters, setShowsVoters] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);
    // One id for this draft, so a send whose answer was lost and is tried again makes one poll.
    const [clientMessageId] = useState(createClientMessageId);

    const submit = async (): Promise<void> => {
        const texts = answers.map((answer) => answer.text);
        const key = pollDraftProblem(question, texts);
        if (key !== null) {
            setProblem(t(key, { max: CHAT_POLL_MAX_OPTIONS, min: CHAT_POLL_MIN_OPTIONS }));

            return;
        }
        setProblem(null);
        try {
            await send.mutateAsync({
                clientMessageId,
                question: question.trim(),
                options: pollDraftAnswers(texts),
                allowsMultiple,
                isAnonymous: !showsVoters,
            });
            onClose();
        } catch (error: unknown) {
            setProblem(describeError(error, translate));
        }
    };

    return (
        <ChatDialog
            title={t('chat.poll.create.title')}
            onClose={onClose}
            footer={
                <>
                    <button type="button" className={QUIET_BUTTON} onClick={onClose}>
                        {t('chat.common.cancel')}
                    </button>
                    <button
                        type="button"
                        className={PRIMARY_BUTTON}
                        disabled={send.isPending}
                        onClick={() => {
                            void submit();
                        }}
                    >
                        {t('chat.poll.create.send')}
                    </button>
                </>
            }
        >
            <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                    <label htmlFor={questionId} className="text-label font-medium text-chat-ink-soft">
                        {t('chat.poll.create.question')}
                    </label>
                    <textarea
                        id={questionId}
                        rows={2}
                        value={question}
                        autoFocus
                        maxLength={CHAT_POLL_QUESTION_MAX_LENGTH}
                        onChange={(event) => {
                            setQuestion(event.target.value);
                        }}
                        className={cn(TEXT_INPUT, 'resize-none')}
                    />
                </div>
                <fieldset className="flex flex-col gap-2">
                    <legend className="pb-2 text-label font-medium text-chat-ink-soft">
                        {t('chat.poll.create.answers')}
                    </legend>
                    {answers.map((answer, index) => (
                        <div key={answer.key} className="flex items-center gap-1.5">
                            <input
                                value={answer.text}
                                maxLength={CHAT_POLL_OPTION_MAX_LENGTH}
                                aria-label={t('chat.poll.create.answer', { number: index + 1 })}
                                placeholder={t('chat.poll.create.answer', { number: index + 1 })}
                                onChange={(event) => {
                                    const value = event.target.value;
                                    setAnswers((current) =>
                                        current.map((entry) =>
                                            entry.key === answer.key ? { ...entry, text: value } : entry,
                                        ),
                                    );
                                }}
                                className={TEXT_INPUT}
                            />
                            {answers.length > CHAT_POLL_MIN_OPTIONS && (
                                <button
                                    type="button"
                                    aria-label={t('chat.poll.create.remove-answer', { number: index + 1 })}
                                    onClick={() => {
                                        setAnswers((current) => current.filter((entry) => entry.key !== answer.key));
                                    }}
                                    className={ICON_BUTTON}
                                >
                                    <CloseIcon className="h-4 w-4" />
                                </button>
                            )}
                        </div>
                    ))}
                    {answers.length < CHAT_POLL_MAX_OPTIONS && (
                        <button
                            type="button"
                            onClick={() => {
                                setAnswers((current) => [...current, newAnswer()]);
                            }}
                            className={cn(
                                'flex items-center gap-1.5 self-start rounded-chat-control px-1 py-1 text-small font-semibold text-chat-link hover:underline',
                                FOCUS_RING,
                            )}
                        >
                            <PlusIcon className="h-4 w-4" />
                            {t('chat.poll.create.add-answer')}
                        </button>
                    )}
                </fieldset>
                <label className="flex items-start gap-2.5 text-small text-chat-ink">
                    <input
                        type="checkbox"
                        checked={allowsMultiple}
                        onChange={(event) => {
                            setAllowsMultiple(event.target.checked);
                        }}
                        className="mt-0.5 h-4 w-4 accent-chat-accent"
                    />
                    {t('chat.poll.create.allow-several')}
                </label>
                <label className="flex items-start gap-2.5 text-small text-chat-ink">
                    <input
                        type="checkbox"
                        checked={showsVoters}
                        onChange={(event) => {
                            setShowsVoters(event.target.checked);
                        }}
                        className="mt-0.5 h-4 w-4 accent-chat-accent"
                    />
                    <span className="flex flex-col gap-0.5">
                        {t('chat.poll.create.show-voters')}
                        <span className="text-caption text-chat-muted">{t('chat.poll.create.show-voters-hint')}</span>
                    </span>
                </label>
                {problem !== null && (
                    <p role="alert" className="text-small text-critical">
                        {problem}
                    </p>
                )}
            </div>
        </ChatDialog>
    );
}
