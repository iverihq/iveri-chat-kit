import type { Nullable, UUID } from '@iveri/contracts';
import { CHAT_FORWARD_TARGETS } from '@iveri/contracts/chat';
import type { ReactNode } from 'react';
import { useState } from 'react';

import { useChatContext, useChatText } from '../provider/index.js';
import { useInbox } from '../query/index.js';
import { conversationHeading, describeError, isForwardable } from '../util/index.js';

import { ChatAvatar } from './ChatAvatar.js';
import { ChatDialog } from './ChatDialog.js';
import { CheckIcon, SearchIcon } from './icons.js';
import { cn, FOCUS_RING, PRIMARY_BUTTON, QUIET_BUTTON, TEXT_INPUT } from './style.js';

/** What became of one conversation something was sent to; `reason` is null when it went. */
export interface ConversationSendOutcome {
    conversationId: UUID;
    reason: Nullable<string>;
}

export interface ConversationPickerDialogProps {
    title: string;
    /** What is being sent, over the list. */
    children?: ReactNode;
    hint: string;
    isPending: boolean;
    onSend: (conversationIds: UUID[]) => Promise<ConversationSendOutcome[]>;
    /** Once everything has gone everywhere it was sent, before `onClose`. */
    onSent?: () => void;
    onClose: () => void;
}

/**
 * Choosing where something goes: up to five of my one-to-one and group conversations that take a message now. What went
 * stays sent; a conversation that refused is named with why, and stays chosen for another try.
 */
export function ConversationPickerDialog({
    title,
    children,
    hint,
    isPending,
    onSend,
    onSent,
    onClose,
}: Readonly<ConversationPickerDialogProps>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const inbox = useInbox('inbox');
    const [query, setQuery] = useState('');
    const [selected, setSelected] = useState<UUID[]>([]);
    const [refusals, setRefusals] = useState<string[]>([]);
    const [problem, setProblem] = useState<string | null>(null);
    const wanted = query.trim().toLocaleLowerCase();
    const all = inbox.conversations
        .filter((conversation) => isForwardable(conversation) && conversation.canSend)
        .map((conversation) => ({ conversation, heading: conversationHeading(conversation, translate) }));
    const choices = all.filter(
        ({ heading }) => wanted.length === 0 || heading.title.toLocaleLowerCase().includes(wanted),
    );
    const isFull = selected.length >= CHAT_FORWARD_TARGETS;

    const toggle = (id: UUID): void => {
        setSelected((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]));
    };

    const send = async (): Promise<void> => {
        setProblem(null);
        try {
            const refused = (await onSend(selected)).filter((outcome) => outcome.reason !== null);
            if (refused.length === 0) {
                onSent?.();
                onClose();

                return;
            }
            setRefusals(
                refused.map(({ conversationId, reason }) =>
                    t('chat.forward.refused-one', {
                        title: all.find(({ conversation }) => conversation.id === conversationId)?.heading.title ?? '',
                        reason: reason ?? '',
                    }),
                ),
            );
            setSelected(refused.map((outcome) => outcome.conversationId));
        } catch (error: unknown) {
            setProblem(describeError(error, translate));
        }
    };

    return (
        <ChatDialog
            title={title}
            onClose={onClose}
            footer={
                <>
                    <button type="button" className={QUIET_BUTTON} onClick={onClose}>
                        {t('chat.common.cancel')}
                    </button>
                    <button
                        type="button"
                        className={PRIMARY_BUTTON}
                        disabled={selected.length === 0 || isPending}
                        onClick={() => {
                            void send();
                        }}
                    >
                        {t('chat.forward.send', { count: selected.length })}
                    </button>
                </>
            }
        >
            <div className="flex flex-col gap-3">
                {children}
                <p className="text-caption text-chat-muted">{hint}</p>
                <div className="relative">
                    <SearchIcon className="pointer-events-none absolute start-3 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-chat-faint" />
                    <input
                        type="search"
                        value={query}
                        autoFocus
                        onChange={(event) => {
                            setQuery(event.target.value);
                        }}
                        aria-label={t('chat.forward.search')}
                        placeholder={t('chat.forward.search')}
                        className={cn(TEXT_INPUT, 'ps-9')}
                    />
                </div>
                {inbox.isLoading && <p className="py-3 text-small text-chat-muted">{t('chat.common.loading')}</p>}
                {!inbox.isLoading && choices.length === 0 && (
                    <p className="py-3 text-small text-chat-muted">{t('chat.forward.empty')}</p>
                )}
                <ul className="flex max-h-80 flex-col gap-0.5 overflow-y-auto" aria-label={t('chat.forward.choices')}>
                    {choices.map(({ conversation, heading }) => {
                        const chosen = selected.includes(conversation.id);

                        return (
                            <li key={conversation.id}>
                                <button
                                    type="button"
                                    role="checkbox"
                                    aria-checked={chosen}
                                    aria-label={heading.title}
                                    disabled={!chosen && isFull}
                                    onClick={() => {
                                        toggle(conversation.id);
                                    }}
                                    className={cn(
                                        'flex w-full items-center gap-3 rounded-chat-card px-2.5 py-2 text-start transition-colors duration-fast hover:bg-chat-raised disabled:opacity-50',
                                        chosen && 'bg-chat-accent-soft',
                                        FOCUS_RING,
                                    )}
                                >
                                    <ChatAvatar
                                        name={heading.title}
                                        image={heading.avatar}
                                        isSelf={heading.isSelf}
                                        size="sm"
                                        className="h-10 w-10"
                                    />
                                    <span className="min-w-0 flex-1 truncate text-body font-medium text-chat-ink">
                                        {heading.title}
                                    </span>
                                    <span
                                        aria-hidden="true"
                                        className={cn(
                                            'flex h-5 w-5 items-center justify-center rounded-full border',
                                            chosen
                                                ? 'border-chat-accent bg-chat-accent text-chat-accent-ink'
                                                : 'border-chat-line-strong',
                                        )}
                                    >
                                        {chosen && <CheckIcon className="h-3 w-3" />}
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
                {refusals.length > 0 && (
                    <div role="alert" className="flex flex-col gap-1 text-small text-critical">
                        <p className="font-semibold">{t('chat.forward.some-refused')}</p>
                        {refusals.map((line) => (
                            <p key={line}>{line}</p>
                        ))}
                    </div>
                )}
                {problem !== null && (
                    <p role="alert" className="text-small text-critical">
                        {problem}
                    </p>
                )}
            </div>
        </ChatDialog>
    );
}
