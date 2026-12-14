import type { ChatMessage } from '@iveri/contracts/chat';

import { useChatContext, useChatText } from '../provider/index.js';
import { useMessageReactors } from '../query/index.js';
import { personName } from '../util/index.js';

import { ChatAvatar } from './ChatAvatar.js';
import { ChatDialog } from './ChatDialog.js';
import { QUIET_BUTTON } from './style.js';

/**
 * Who reacted to a message: each emoji with the people who chose it, as the conversation names them. Fetched when
 * opened, so a message's chips cost nothing until somebody asks.
 */
export function ReactorsDialog({
    message,
    onClose,
}: Readonly<{ message: ChatMessage; onClose: () => void }>): React.JSX.Element {
    const t = useChatText();
    const { translate, currentUserId } = useChatContext();
    const reactors = useMessageReactors(message.id, true);

    return (
        <ChatDialog
            title={t('chat.reaction.people-title')}
            onClose={onClose}
            footer={
                <button type="button" className={QUIET_BUTTON} onClick={onClose}>
                    {t('chat.common.close')}
                </button>
            }
        >
            {reactors.isError && (
                <p role="alert" className="text-small text-critical">
                    {t('chat.reaction.people-failed')}
                </p>
            )}
            <div className="flex flex-col gap-4">
                {(reactors.data?.reactions ?? []).map((entry) => (
                    <section
                        key={entry.emoji}
                        aria-label={t('chat.reaction.count', { count: entry.people.length, emoji: entry.emoji })}
                    >
                        <h3 className="flex items-center gap-2 text-small font-semibold text-chat-ink">
                            <span aria-hidden="true" className="text-[1.1rem] leading-none">
                                {entry.emoji}
                            </span>
                            <span className="text-caption text-chat-muted tabular-nums">
                                {t('chat.reaction.people-count', { count: entry.people.length })}
                            </span>
                        </h3>
                        <ul className="flex flex-col gap-1 pt-1.5">
                            {entry.people.map((person) => {
                                const name =
                                    person.userId === currentUserId
                                        ? t('chat.common.you')
                                        : personName(person, translate);

                                return (
                                    <li key={person.userId} className="flex items-center gap-2.5">
                                        <ChatAvatar name={name} image={person.avatar} size="xs" />
                                        <span className="min-w-0 break-words text-small text-chat-ink-soft">
                                            {name}
                                        </span>
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                ))}
            </div>
        </ChatDialog>
    );
}
