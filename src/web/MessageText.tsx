import type { Nullable, UUID } from '@iveri/contracts';
import type { ChatMention } from '@iveri/contracts/chat';

import { messageParts } from '../util/index.js';

import { cn, FOCUS_RING } from './style.js';

export interface MessageTextProps {
    text: string;
    mentions?: readonly ChatMention[];
    /** Me, whose own name is tinted where a message mentions me. */
    meId?: Nullable<UUID>;
    className?: string;
}

/** Something a person wrote, its line breaks kept, with web addresses and mentioned names drawn as what they are. */
export function MessageText({
    text,
    mentions = [],
    meId = null,
    className = 'text-body text-chat-ink',
}: Readonly<MessageTextProps>): React.JSX.Element {
    return (
        <p className={cn('break-words whitespace-pre-wrap [overflow-wrap:anywhere]', className)}>
            {messageParts(text, mentions).map((part, index) =>
                part.type === 'mention' ? (
                    <span
                        key={`mention-${index}`}
                        className={cn(
                            'font-semibold text-chat-accent',
                            part.userId === meId && 'rounded-sm bg-chat-accent-soft px-0.5',
                        )}
                    >
                        {part.text}
                    </span>
                ) : part.type === 'link' ? (
                    <a
                        key={`link-${index}`}
                        href={part.href}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className={cn('text-chat-link underline underline-offset-2 hover:text-chat-accent', FOCUS_RING)}
                    >
                        {part.text}
                    </a>
                ) : (
                    <span key={`text-${index}`}>{part.text}</span>
                ),
            )}
        </p>
    );
}
