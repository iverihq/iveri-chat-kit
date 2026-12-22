import type { ChatConversationSummary } from '@iveri/contracts/chat';

import { useChatContext, useChatText } from '../provider/index.js';
import { isMuted } from '../query/index.js';
import {
    activeStatusLine,
    conversationHeading,
    formatInboxTime,
    formatUnreadBadge,
    isConversationUnread,
    isOnlyMarkedUnread,
    inboxDraftText,
    scheduledCounts,
    lastMessageExcerpt,
    STATUS_LINE_FALLBACK_EMOJI,
    statusLineText,
} from '../util/index.js';

import { ChatAvatar } from './ChatAvatar.js';
import { ConversationMenu } from './ConversationMenu.js';
import { MuteIcon, PersonAddIcon, PinIcon } from './icons.js';
import { cn, FOCUS_RING, LABEL_BADGE, LABEL_ROW, NAME_BESIDE_LABEL } from './style.js';

export interface InboxRowProps {
    conversation: ChatConversationSummary;
    isSelected: boolean;
    now: Date;
    onSelect: () => void;
    onGone?: () => void;
}

/**
 * One conversation in the inbox: who, the last thing said, when, and how much is unread.
 *
 * The row is a button and its menu a sibling, never a button inside a button. Unread rows carry the
 * count in a badge **and** a heavier excerpt, so the difference is not colour alone; a muted
 * conversation's badge goes grey, because it should still say "there is something" without asking for
 * attention the person turned off. A conversation I marked unread myself reads as unread too, with a dot
 * where a count would be, since there is no number to give.
 */
export function InboxRow({
    conversation,
    isSelected,
    now,
    onSelect,
    onGone,
}: Readonly<InboxRowProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone, currentUserId, allowScheduledMessages, allowJoinApproval, allowStatusLine } =
        useChatContext();
    const heading = conversationHeading(conversation, translate);
    const statusLine = allowStatusLine ? activeStatusLine(conversation.other?.statusLine, now) : null;
    const isUnread = isConversationUnread(conversation);
    const muted = isMuted(conversation.mutedUntil, now);
    const badge = formatUnreadBadge(conversation.unreadCount, locale);
    const excerpt = lastMessageExcerpt(conversation.lastMessage, translate, {
        // A sender's name only helps where more than two people talk: in a ride's chat it is the title already.
        isGroup: conversation.isGroup || conversation.memberCount > 2,
        isSelf: conversation.isSelf,
        myUserId: currentUserId,
        time: { locale, timeZone, now },
    });
    // One of mine that never went out needs something of me, so it comes before a draft and the last message.
    const failedCount = allowScheduledMessages ? scheduledCounts(conversation).failed : 0;
    const waitingToJoin = allowJoinApproval ? (conversation.joinRequestCount ?? 0) : 0;
    const draftText = inboxDraftText(conversation, { isOpen: isSelected });
    const time =
        conversation.lastMessage === null
            ? ''
            : formatInboxTime(conversation.lastMessage.sentAt, translate, { locale, timeZone, now });

    return (
        // Raised while focus is inside it, which is while its menu is open: the hover-revealed menu sits in a
        // translated wrapper, a stacking context of its own, so without this the rows below draw over the menu.
        <li className="group/row relative flex items-center focus-within:z-10">
            <button
                type="button"
                onClick={onSelect}
                aria-current={isSelected ? 'true' : undefined}
                className={cn(
                    'flex min-w-0 flex-1 items-center gap-3 rounded-chat-card px-3 py-2.5 text-start transition-colors duration-fast',
                    isSelected
                        ? 'bg-chat-accent-soft shadow-[inset_3px_0_0_var(--color-accent)]'
                        : 'hover:bg-chat-raised',
                    FOCUS_RING,
                )}
            >
                <ChatAvatar name={heading.title} image={heading.avatar} isSelf={heading.isSelf} />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex min-w-0 items-baseline gap-2 overflow-hidden">
                        <span className={cn(LABEL_ROW, 'flex-1 items-baseline')}>
                            <span
                                className={cn(
                                    'truncate text-body text-chat-ink',
                                    NAME_BESIDE_LABEL,
                                    isUnread ? 'font-semibold' : 'font-medium',
                                )}
                            >
                                {heading.title}
                            </span>
                            {statusLine !== null && (
                                <span title={statusLineText(statusLine)} className="shrink-0">
                                    <span aria-hidden="true">{statusLine.emoji ?? STATUS_LINE_FALLBACK_EMOJI}</span>
                                    <span className="sr-only">{statusLineText(statusLine)}</span>
                                </span>
                            )}
                            {heading.label !== null && (
                                <span title={heading.label} className={cn(LABEL_BADGE, 'text-caption text-chat-muted')}>
                                    {heading.label}
                                </span>
                            )}
                        </span>
                        <span
                            className={cn(
                                // Hidden while the menu button shows in its place, as the badges are, so neither
                                // covers the other.
                                'ms-auto shrink-0 text-caption tabular-nums [@media(hover:hover)]:group-focus-within/row:opacity-0 [@media(hover:hover)]:group-hover/row:opacity-0',
                                isUnread && !muted ? 'font-semibold text-chat-accent' : 'text-chat-faint',
                            )}
                        >
                            {time}
                        </span>
                    </span>
                    {heading.subtitle !== null && (
                        <span className="truncate text-caption text-chat-muted">{heading.subtitle}</span>
                    )}
                    <span className="flex min-w-0 items-center gap-2">
                        {conversation.isRequest && (
                            <span className="shrink-0 rounded-full bg-chat-raised px-2 py-px text-2xs font-semibold text-chat-ink-soft">
                                {t('chat.inbox.request')}
                            </span>
                        )}
                        <span
                            className={cn(
                                'min-w-0 truncate text-small',
                                isUnread ? 'font-medium text-chat-ink-soft' : 'text-chat-muted',
                            )}
                        >
                            {failedCount > 0 ? (
                                <span className="font-medium text-critical">
                                    {t('chat.schedule.bar-failed', { count: failedCount })}
                                </span>
                            ) : draftText === null ? (
                                excerpt
                            ) : (
                                <>
                                    <span className="font-medium text-critical">{t('chat.inbox.draft')}</span>{' '}
                                    {draftText}
                                </>
                            )}
                        </span>
                        <span className="ms-auto flex shrink-0 items-center gap-1.5 text-chat-faint [@media(hover:hover)]:group-focus-within/row:opacity-0 [@media(hover:hover)]:group-hover/row:opacity-0">
                            {muted && (
                                <span title={t('chat.inbox.muted')}>
                                    <MuteIcon className="h-4 w-4" />
                                    <span className="sr-only">{t('chat.inbox.muted')}</span>
                                </span>
                            )}
                            {conversation.isPinned && (
                                <span title={t('chat.inbox.pinned')}>
                                    <PinIcon className="h-4 w-4" />
                                    <span className="sr-only">{t('chat.inbox.pinned')}</span>
                                </span>
                            )}
                            {waitingToJoin > 0 && (
                                <span title={t('chat.group.join-waiting', { count: waitingToJoin })}>
                                    <PersonAddIcon className="h-4 w-4 text-chat-accent" />
                                    <span className="sr-only">
                                        {t('chat.group.join-waiting', { count: waitingToJoin })}
                                    </span>
                                </span>
                            )}
                            {conversation.unreadMentionCount > 0 && (
                                // An @ in the accent even when the conversation is muted: a mention reaches a muted
                                // person, which is what it is for.
                                <span
                                    title={t('chat.inbox.mentioned', { count: conversation.unreadMentionCount })}
                                    className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-chat-accent text-2xs font-bold text-chat-accent-ink"
                                >
                                    <span aria-hidden="true">@</span>
                                    <span className="sr-only">
                                        {t('chat.inbox.mentioned', { count: conversation.unreadMentionCount })}
                                    </span>
                                </span>
                            )}
                            {isOnlyMarkedUnread(conversation) && (
                                <span
                                    title={t('chat.inbox.marked-unread')}
                                    className={cn(
                                        'inline-flex h-5 w-5 items-center justify-center',
                                        muted ? 'text-chat-line-strong' : 'text-chat-accent',
                                    )}
                                >
                                    <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-current" />
                                    <span className="sr-only">{t('chat.inbox.marked-unread')}</span>
                                </span>
                            )}
                            {badge.length > 0 && (
                                <span
                                    className={cn(
                                        'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-2xs font-semibold tabular-nums',
                                        muted
                                            ? 'bg-chat-line-strong text-chat-ink-soft'
                                            : 'bg-chat-accent text-chat-accent-ink',
                                    )}
                                >
                                    <span aria-hidden="true">{badge}</span>
                                    <span className="sr-only">
                                        {t('chat.inbox.unread', { count: conversation.unreadCount })}
                                    </span>
                                </span>
                            )}
                        </span>
                    </span>
                </span>
            </button>
            {/* A pointer reveals the menu, centred on the row's end, in place of the time and the badges, which hide
                while it shows; a touch screen has no hover, so there it keeps a column of its own beside the row. */}
            <div className="shrink-0 pe-1 [@media(hover:hover)]:absolute [@media(hover:hover)]:end-2 [@media(hover:hover)]:top-1/2 [@media(hover:hover)]:-translate-y-1/2 [@media(hover:hover)]:pe-0 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within/row:opacity-100 [@media(hover:hover)]:group-hover/row:opacity-100">
                <ConversationMenu
                    conversation={conversation}
                    label={t('chat.inbox.options', { title: heading.title })}
                    onGone={onGone}
                    offerReadToggle
                    triggerClassName="h-8 w-8 bg-chat-surface shadow-sm ring-1 ring-chat-line"
                />
            </div>
        </li>
    );
}
