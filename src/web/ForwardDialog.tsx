import type { UUID } from '@iveri/contracts';
import { CHAT_FORWARD_TARGETS, type ChatMessage } from '@iveri/contracts/chat';
import { useState } from 'react';

import { useChatContext, useChatText } from '../provider/index.js';
import { useForwardMessage, useForwardMessages, useInbox } from '../query/index.js';
import { conversationHeading, describeError, describeRefusal, isForwardable, messageExcerpt } from '../util/index.js';

import { ChatAvatar } from './ChatAvatar.js';
import { ChatDialog } from './ChatDialog.js';
import { CheckIcon, SearchIcon } from './icons.js';
import { cn, FOCUS_RING, PRIMARY_BUTTON, QUIET_BUTTON, TEXT_INPUT } from './style.js';

export interface ForwardDialogProps {
    /** One message, or several of one conversation. */
    messages: readonly ChatMessage[];
    /** Once everything has gone everywhere it was sent, before `onClose`. */
    onSent?: () => void;
    onClose: () => void;
}

/** How many of the chosen messages are quoted above the list; the title says how many there are. */
const QUOTED_MESSAGES = 3;

/**
 * Choosing where messages go: up to five of my one-to-one and group conversations that take a message now.
 * They go as mine, marked forwarded, never naming who first wrote them, which the dialog says before it is sent.
 */
export function ForwardDialog({ messages, onSent, onClose }: Readonly<ForwardDialogProps>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const inbox = useInbox('inbox');
    const forwardOne = useForwardMessage();
    const forwardSeveral = useForwardMessages();
    const isPending = forwardOne.isPending || forwardSeveral.isPending;
    const [query, setQuery] = useState('');
    const [selected, setSelected] = useState<UUID[]>([]);
    const [refusals, setRefusals] = useState<string[]>([]);
    const [problem, setProblem] = useState<string | null>(null);
    const wanted = query.trim().toLocaleLowerCase();
    const choices = inbox.conversations
        .filter((conversation) => isForwardable(conversation) && conversation.canSend)
        .map((conversation) => ({ conversation, heading: conversationHeading(conversation, translate) }))
        .filter(({ heading }) => wanted.length === 0 || heading.title.toLocaleLowerCase().includes(wanted));
    const isFull = selected.length >= CHAT_FORWARD_TARGETS;

    const toggle = (id: UUID): void => {
        setSelected((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]));
    };

    const send = async (): Promise<void> => {
        setProblem(null);
        try {
            const outcomes =
                messages.length === 1
                    ? (await forwardOne.mutateAsync({ messageId: messages[0].id, conversationIds: selected })).results
                    : await forwardSeveral.mutateAsync({
                          messageIds: messages.map((message) => message.id),
                          conversationIds: selected,
                      });
            const refused = outcomes.filter((outcome) => outcome.refusal !== null);
            if (refused.length === 0) {
                onSent?.();
                onClose();

                return;
            }
            // What went stays sent; what did not is named, with why, and stays chosen for another try.
            setRefusals(
                refused.map((outcome) => {
                    const title =
                        choices.find(({ conversation }) => conversation.id === outcome.conversationId)?.heading.title ??
                        '';

                    return t('chat.forward.refused-one', {
                        title,
                        reason: describeRefusal(outcome.refusal, translate),
                    });
                }),
            );
            setSelected(refused.map((outcome) => outcome.conversationId));
        } catch (error: unknown) {
            setProblem(describeError(error, translate));
        }
    };

    return (
        <ChatDialog
            title={
                messages.length === 1
                    ? t('chat.forward.title')
                    : t('chat.forward.title-many', { count: messages.length })
            }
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
                <blockquote className="rounded-chat-control border-s-[3px] border-chat-line-strong bg-chat-canvas px-3 py-2 text-small text-chat-ink-soft">
                    {messages.slice(0, QUOTED_MESSAGES).map((message) => (
                        <span
                            key={message.id}
                            className={cn('break-words', messages.length === 1 ? 'line-clamp-3' : 'line-clamp-1')}
                        >
                            {messageExcerpt(message, translate)}
                        </span>
                    ))}
                    {messages.length > QUOTED_MESSAGES && <span aria-hidden="true">…</span>}
                </blockquote>
                <p className="text-caption text-chat-muted">{t('chat.forward.hint', { max: CHAT_FORWARD_TARGETS })}</p>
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
