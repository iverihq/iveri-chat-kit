import type { Nullable } from '@iveri/contracts';
import type { ChatReactionSummary } from '@iveri/contracts/chat';

import { useChatContext, useChatText } from '../provider/index.js';
import { formatNumber } from '../util/index.js';

import { PeopleIcon } from './icons.js';
import { cn, FOCUS_RING } from './style.js';

export interface ReactionBarProps {
    reactions: ChatReactionSummary[];
    isOwn: boolean;
    disabled?: boolean;
    onReact: (emoji: Nullable<string>) => void;
    /** Off for every message but the one Tab stops at. */
    isTabStop?: boolean;
    /** Draws a last chip that opens who reacted. */
    onShowReactors?: () => void;
}

/**
 * The reactions under a bubble, tucked against its lower edge. Each chip is a toggle: pressing mine takes
 * it away, pressing another moves mine to it, since a person has one reaction per message. `aria-pressed`
 * says which is mine, as well as the tint.
 */
export function ReactionBar({
    reactions,
    isOwn,
    disabled = false,
    onReact,
    isTabStop = true,
    onShowReactors,
}: Readonly<ReactionBarProps>): React.JSX.Element | null {
    const t = useChatText();
    const { locale } = useChatContext();
    if (reactions.length === 0) return null;

    const tabIndex = isTabStop ? undefined : -1;

    return (
        <div
            className={cn('relative z-[1] -mt-1.5 flex flex-wrap gap-1 px-2', isOwn ? 'justify-end' : 'justify-start')}
        >
            {reactions.map((reaction) => (
                <button
                    key={reaction.emoji}
                    type="button"
                    disabled={disabled}
                    tabIndex={tabIndex}
                    aria-pressed={reaction.isMine}
                    aria-label={t('chat.reaction.count', { count: reaction.count, emoji: reaction.emoji })}
                    onClick={() => {
                        onReact(reaction.isMine ? null : reaction.emoji);
                    }}
                    className={cn(
                        'inline-flex h-6 items-center gap-1 rounded-full border px-2 text-caption shadow-sm transition-colors duration-fast',
                        reaction.isMine
                            ? 'border-chat-accent-line bg-chat-accent-soft font-semibold text-chat-accent'
                            : 'border-chat-line bg-chat-surface text-chat-ink-soft hover:border-chat-line-strong',
                        'disabled:cursor-default',
                        FOCUS_RING,
                    )}
                >
                    <span aria-hidden="true" className="text-[0.9rem] leading-none">
                        {reaction.emoji}
                    </span>
                    {reaction.count > 1 && <span className="tabular-nums">{formatNumber(reaction.count, locale)}</span>}
                </button>
            ))}
            {onShowReactors !== undefined && (
                <button
                    type="button"
                    tabIndex={tabIndex}
                    aria-label={t('chat.reaction.see-who')}
                    title={t('chat.reaction.see-who')}
                    onClick={onShowReactors}
                    className={cn(
                        'inline-flex h-6 items-center rounded-full border border-chat-line bg-chat-surface px-1.5 text-chat-muted shadow-sm transition-colors duration-fast hover:border-chat-line-strong hover:text-chat-ink',
                        FOCUS_RING,
                    )}
                >
                    <PeopleIcon className="h-3.5 w-3.5" />
                </button>
            )}
        </div>
    );
}
