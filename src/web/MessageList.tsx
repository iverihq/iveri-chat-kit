import type { Nullable, UUID } from '@iveri/contracts';
import { CHAT_SELECTED_MESSAGES, ChatParticipantStatus } from '@iveri/contracts/chat';
import type { ChatAttachment, ChatConversation, ChatMessage } from '@iveri/contracts/chat';
import type { RefObject } from 'react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';

import type { ChatDeleteScope } from '../client/index.js';
import { useChatContext, useChatText, useNow } from '../provider/index.js';
import type { ChatMessagesState, UnseenMentions } from '../query/index.js';
import {
    firstUnreadKey,
    formatDayLabel,
    formatUnreadBadge,
    groupMessages,
    personName,
    quotedEvent,
    readStateOf,
    systemNoticeText,
    type ChatMessageRun,
    type ChatThreadItem,
} from '../util/index.js';

import { ArrivingMessages } from './ArrivingMessages.js';
import { ChatAvatar } from './ChatAvatar.js';
import { ArrowDownIcon, AtIcon, ChatBubblesIcon } from './icons.js';
import { MessageBubble, type BubblePosition, type BubbleSelection } from './MessageBubble.js';
import { cn, FOCUS_RING, QUIET_BUTTON } from './style.js';
import { focusThreadItem, THREAD_ITEM, useMessageFocus } from './use-message-focus.js';

/** Within this many pixels of the end counts as "at the bottom": new messages keep the view pinned there. */
const BOTTOM_SLACK_PX = 96;

export interface MessageListProps {
    conversation: ChatConversation;
    messages: ChatMessagesState;
    /** My read position when the conversation was opened, frozen so the "new messages" line stays put. */
    openedLastReadSeq: number;
    highlightedSeq: Nullable<number>;
    scrollerRef: RefObject<HTMLDivElement | null>;
    /** Called while the newest message is in view, with its `seq`. */
    onReadUpTo: (seq: number) => void;
    onReply: (message: ChatMessage) => void;
    onEdit: (message: ChatMessage) => void;
    onReport: (message: ChatMessage) => void;
    onPin?: (messageId: UUID, pinned: boolean) => void;
    onReact: (messageId: UUID, emoji: Nullable<string>) => void;
    onDelete: (messageId: UUID, scope: ChatDeleteScope) => Promise<void>;
    onJumpTo: (seq: number) => void;
    /** Where the conversation names me and I have not looked yet. Absent, no way to them is offered. */
    mentions?: UnseenMentions;
    onOpenPhoto: (photos: ChatAttachment[], index: number, senderName: string) => void;
    /** Opens the card of a person somebody passed on. Absent, theirs is only drawn. */
    onOpenPerson?: (userId: UUID) => void;
    onRetry: (clientMessageId: UUID) => void;
    onDiscard: (clientMessageId: UUID) => void;
    /** Starts choosing several messages with this one. Absent, it is not offered. */
    onSelect?: (messageId: UUID) => void;
    /** What is chosen, while messages are being chosen; null otherwise. */
    selectedIds?: Nullable<readonly UUID[]>;
    onToggleSelected?: (messageId: UUID) => void;
}

function positionIn(run: ChatMessageRun, index: number): BubblePosition {
    if (run.items.length === 1) return 'single';
    if (index === 0) return 'first';

    return index === run.items.length - 1 ? 'last' : 'middle';
}

/**
 * The conversation itself: days under their separators, each day as runs by sender, notices centred.
 *
 * A `log`, which is what a screen reader expects of a chat, with its own announcing turned off: what has just arrived
 * is said by `ArrivingMessages`, once. Tab stops at one message and the arrows go to the others (`useMessageFocus`). Scrolling
 * is handled here and nowhere else: opening lands on the "new messages" line (or the end), loading older
 * pages keeps what was on screen exactly where it was, and an arriving message keeps the view at the end
 * only if the reader was already there (or wrote it), so reading back through a conversation is never
 * interrupted by it moving.
 */
export function MessageList({
    conversation,
    messages,
    openedLastReadSeq,
    highlightedSeq,
    scrollerRef,
    onReadUpTo,
    onReply,
    onEdit,
    onReport,
    onPin,
    onReact,
    onDelete,
    onJumpTo,
    mentions,
    onOpenPhoto,
    onOpenPerson,
    onRetry,
    onDiscard,
    onSelect,
    selectedIds = null,
    onToggleSelected,
}: Readonly<MessageListProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone, currentUserId } = useChatContext();
    const now = useNow();
    const [isAwayFromBottom, setIsAwayFromBottom] = useState(false);
    const atBottom = useRef(true);
    const previous = useRef<{ firstKey: string | null; lastKey: string | null; height: number; top: number }>({
        firstKey: null,
        lastKey: null,
        height: 0,
        top: 0,
    });

    const { items } = messages;
    const dividerKey = useMemo(() => firstUnreadKey(items, openedLastReadSeq), [items, openedLastReadSeq]);
    const sections = useMemo(
        () => groupMessages(items, { myUserId: currentUserId ?? null, timeZone, breakBefore: dividerKey }),
        [items, currentUserId, timeZone, dividerKey],
    );
    const activeOthers = conversation.participants.filter(
        (participant) => !participant.isMe && participant.status === ChatParticipantStatus.ACTIVE,
    ).length;
    const showsSenders = conversation.isGroup || activeOthers > 1;
    const messageIds = useMemo(
        () => items.flatMap((item) => (item.type === 'message' ? [item.message.id] : [])),
        [items],
    );
    const { currentId, ...focusHandlers } = useMessageFocus(messageIds, scrollerRef);
    const newestSeq = messages.window.messages.at(-1)?.seq ?? 0;

    const reportReadIfAtEnd = (): void => {
        if (atBottom.current && typeof document !== 'undefined' && document.visibilityState === 'visible') {
            onReadUpTo(newestSeq);
        }
    };

    const pinToBottom = (): void => {
        const node = scrollerRef.current;
        if (node !== null && atBottom.current) node.scrollTop = node.scrollHeight;
    };

    useLayoutEffect(() => {
        const node = scrollerRef.current;
        if (node === null) return;

        const firstKey = items[0]?.key ?? null;
        const lastKey = items.at(-1)?.key ?? null;
        const before = previous.current;

        if (before.lastKey === null && lastKey !== null) {
            // First paint of a conversation: the "new messages" line if there is one, else the end.
            const divider = node.querySelector<HTMLElement>('[data-new-messages]');
            if (divider !== null) {
                node.scrollTop = Math.max(0, divider.offsetTop - node.clientHeight / 3);
                atBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < BOTTOM_SLACK_PX;
            } else {
                node.scrollTop = node.scrollHeight;
                atBottom.current = true;
            }
        } else if (firstKey !== before.firstKey && lastKey === before.lastKey) {
            // Older messages arrived above: keep what the reader was looking at exactly where it was.
            node.scrollTop = before.top + (node.scrollHeight - before.height);
        } else if (lastKey !== before.lastKey && lastKey !== null) {
            const newest = items.at(-1);
            const isMine = newest?.type === 'pending' || (newest?.type === 'message' && newest.message.isOwn);
            if (atBottom.current || isMine) {
                node.scrollTop = node.scrollHeight;
                atBottom.current = true;
            }
        }

        previous.current = { firstKey, lastKey, height: node.scrollHeight, top: node.scrollTop };
    }, [items, scrollerRef]);

    // What stands around the thread changes height after it was scrolled: the header's status line arrives and wraps, the
    // composer grows as somebody types, the bar for chosen messages takes its place. Each would hide the newest message.
    useLayoutEffect(() => {
        const node = scrollerRef.current;
        if (node === null || typeof ResizeObserver === 'undefined') return undefined;
        const observer = new ResizeObserver(() => {
            if (atBottom.current) node.scrollTop = node.scrollHeight;
        });
        observer.observe(node);

        return (): void => {
            observer.disconnect();
        };
    }, [scrollerRef]);

    /** Tells which messages naming me are on screen: those need no button to get to. */
    const reportMentionsInView = (): void => {
        const node = scrollerRef.current;
        if (node === null || mentions === undefined || mentions.seqs.length === 0 || node.clientHeight === 0) return;
        const frame = node.getBoundingClientRect();
        const inView = mentions.seqs.filter((seq) => {
            const place = node.querySelector(`[data-seq="${seq}"]`)?.getBoundingClientRect();

            return place !== undefined && place.top < frame.bottom && place.bottom > frame.top;
        });
        if (inView.length > 0) mentions.markSeen(inView);
    };

    useLayoutEffect(() => {
        reportReadIfAtEnd();
        reportMentionsInView();
    });

    const onScroll = (): void => {
        const node = scrollerRef.current;
        if (node === null) return;
        // `overflow-x-hidden` stops a person scrolling sideways, not the browser: moving focus into a message's menu,
        // whose toolbar sits past the thread's edge on a phone, scrolled the thread 55px sideways and it stayed there.
        if (node.scrollLeft !== 0) node.scrollLeft = 0;
        atBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < BOTTOM_SLACK_PX;
        previous.current = { ...previous.current, height: node.scrollHeight, top: node.scrollTop };
        setIsAwayFromBottom(!atBottom.current);
        reportReadIfAtEnd();
        reportMentionsInView();
        if (node.scrollTop < 160 && messages.hasOlder && !messages.isLoadingOlder) void messages.loadOlder();
    };

    const selectionOf = (item: ChatThreadItem): BubbleSelection | undefined => {
        if (selectedIds === null || onToggleSelected === undefined || item.type !== 'message') return undefined;
        const isSelected = selectedIds.includes(item.message.id);

        return {
            isSelected,
            isDisabled: !isSelected && selectedIds.length >= CHAT_SELECTED_MESSAGES,
            onToggle: onToggleSelected,
        };
    };

    const renderRun = (run: ChatMessageRun): React.JSX.Element => {
        const first = run.items[0];

        if (run.isSystem && first.type === 'message') {
            const quoted = quotedEvent(first.message);
            const notice = systemNoticeText(first.message.systemKey ?? '', first.message.systemVariables, translate, {
                myUserId: currentUserId,
                time: { locale, timeZone, now },
            });

            return (
                <div
                    key={run.key}
                    data-seq={first.message.seq}
                    {...{ [THREAD_ITEM]: first.message.id }}
                    role="group"
                    aria-label={quoted === null ? notice : `${quoted.title}. ${notice}`}
                    tabIndex={first.message.id === currentId ? 0 : -1}
                    className={cn('flex justify-center rounded-chat-control px-6 py-1', FOCUS_RING)}
                >
                    <div className="max-w-md rounded-chat-control bg-chat-sunken px-3 py-1.5 text-center text-small text-chat-ink-soft">
                        {quoted !== null && (
                            <button
                                type="button"
                                aria-label={t('chat.event.show', { title: quoted.title })}
                                onClick={() => {
                                    onJumpTo(quoted.seq);
                                }}
                                className={cn(
                                    'font-semibold break-words text-chat-link [overflow-wrap:anywhere] hover:underline',
                                    FOCUS_RING,
                                )}
                            >
                                {quoted.title}
                            </button>
                        )}
                        <p>{notice}</p>
                    </div>
                </div>
            );
        }

        const sender = first.type === 'message' ? first.message.sender : null;
        const senderName = sender === null ? t('chat.common.you') : personName(sender, translate);
        const showSender = showsSenders && !run.isOwn && sender !== null;

        return (
            <div
                key={run.key}
                className={cn('flex items-end gap-2', run.isOwn ? 'justify-end ps-10' : 'justify-start pe-10')}
            >
                {showsSenders && !run.isOwn && (
                    <div className="w-8 shrink-0 pb-0.5">
                        <ChatAvatar name={senderName} image={sender?.avatar ?? null} size="sm" />
                    </div>
                )}
                <div
                    className={cn(
                        'flex max-w-[min(36rem,100%)] min-w-0 flex-col gap-1',
                        run.isOwn ? 'items-end' : 'items-start',
                    )}
                >
                    {showSender && (
                        <span className="px-1 text-caption font-semibold text-chat-ink-soft">{senderName}</span>
                    )}
                    {run.items.map((item, index) => (
                        <MessageBubble
                            key={item.key}
                            item={item}
                            conversation={conversation}
                            position={positionIn(run, index)}
                            readState={readStateOf(item, conversation)}
                            isHighlighted={item.type === 'message' && item.message.seq === highlightedSeq}
                            now={now}
                            onReply={onReply}
                            onEdit={onEdit}
                            onReport={onReport}
                            onPin={onPin}
                            onReact={onReact}
                            onDelete={onDelete}
                            onJumpTo={onJumpTo}
                            onOpenPhoto={(photos, photoIndex) => {
                                onOpenPhoto(photos, photoIndex, senderName);
                            }}
                            onOpenPerson={onOpenPerson}
                            onRetry={onRetry}
                            onDiscard={onDiscard}
                            onMediaLoad={pinToBottom}
                            onSelect={onSelect}
                            selection={selectionOf(item)}
                            isCurrent={item.type === 'message' && item.message.id === currentId}
                        />
                    ))}
                </div>
            </div>
        );
    };

    return (
        <div className="relative flex min-h-0 flex-1 flex-col">
            <div
                ref={scrollerRef}
                role="log"
                aria-live="off"
                aria-label={t('chat.thread.messages')}
                // Focused when choosing messages ends; Tab goes to a message instead, and the arrows scroll with it.
                tabIndex={-1}
                {...focusHandlers}
                onScroll={onScroll}
                // overflow-x-hidden: a message's toolbar is laid out beside its bubble even while hidden, and
                // beside a wide bubble it reached past the thread, which then scrolled sideways for good. A thread
                // only scrolls down; the toolbar moves above the bubble where there is no room (`placeToolbar`).
                className={cn(
                    'min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-3 py-3 [overflow-anchor:none] sm:px-5',
                    FOCUS_RING,
                )}
            >
                {messages.hasOlder && (
                    <div className="flex justify-center pb-2">
                        <button
                            type="button"
                            className={cn(QUIET_BUTTON, 'min-h-8 px-3 text-caption')}
                            disabled={messages.isLoadingOlder}
                            onClick={() => {
                                void messages.loadOlder();
                            }}
                        >
                            {messages.isLoadingOlder ? t('chat.common.loading') : t('chat.thread.load-older')}
                        </button>
                    </div>
                )}

                {items.length === 0 && !messages.isLoading && (
                    <div className="flex h-full flex-col items-center justify-center px-8 py-16 text-center">
                        <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-chat-accent-soft text-chat-accent">
                            <ChatBubblesIcon />
                        </span>
                        <p className="font-chat-display text-h3 font-semibold text-chat-ink">
                            {t(conversation.isSelf === true ? 'chat.self.title' : 'chat.thread.empty')}
                        </p>
                        <p className="mt-1 text-small text-chat-muted">
                            {t(conversation.isSelf === true ? 'chat.self.empty-hint' : 'chat.thread.empty-hint')}
                        </p>
                    </div>
                )}

                {sections.map((section) => {
                    const dayLabel = formatDayLabel(section.firstSentAt, translate, { locale, timeZone, now });

                    return (
                        <section key={section.day} aria-label={dayLabel} className="pb-2">
                            <div className="flex justify-center py-2">
                                <span className="rounded-full border border-chat-line bg-chat-surface px-3 py-0.5 text-caption font-medium text-chat-muted shadow-sm">
                                    {dayLabel}
                                </span>
                            </div>
                            {/* overflow-x-visible: @iveri/react-kit's theme makes every `main section > div` scroll
                                sideways (for wide tables), and this is one. The thread clips instead. */}
                            <div className="flex flex-col gap-3 overflow-x-visible">
                                {section.runs.map((run) => (
                                    <div key={run.key} className="flex flex-col gap-3">
                                        {run.key === dividerKey && (
                                            <div
                                                data-new-messages=""
                                                className="flex items-center gap-3 px-2 text-caption font-semibold text-chat-accent"
                                            >
                                                <span className="h-px flex-1 bg-chat-accent-line" />
                                                {t('chat.thread.new-messages')}
                                                <span className="h-px flex-1 bg-chat-accent-line" />
                                            </div>
                                        )}
                                        {renderRun(run)}
                                    </div>
                                ))}
                            </div>
                        </section>
                    );
                })}
            </div>

            <ArrivingMessages
                conversationId={conversation.id}
                messages={messages.window.messages}
                isLoaded={!messages.isLoading}
            />

            {mentions !== undefined && mentions.seqs.length > 0 && (
                <button
                    type="button"
                    aria-label={t('chat.mentions.jump', { count: mentions.seqs.length })}
                    title={t('chat.mentions.jump', { count: mentions.seqs.length })}
                    onClick={() => {
                        onJumpTo(mentions.seqs[0]);
                        mentions.markSeen([mentions.seqs[0]]);
                    }}
                    className={cn(
                        'absolute end-4 flex h-10 w-10 animate-fade-in items-center justify-center rounded-full border border-chat-line bg-chat-surface text-chat-accent shadow-md hover:bg-chat-raised',
                        isAwayFromBottom ? 'bottom-15' : 'bottom-3',
                        FOCUS_RING,
                    )}
                >
                    <AtIcon />
                    <span
                        aria-hidden="true"
                        className="absolute -end-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-chat-accent px-1 text-2xs font-bold text-chat-accent-ink tabular-nums"
                    >
                        {formatUnreadBadge(mentions.seqs.length, locale)}
                    </span>
                </button>
            )}
            {isAwayFromBottom && (
                <button
                    type="button"
                    aria-label={t('chat.thread.jump-latest')}
                    onClick={() => {
                        const node = scrollerRef.current;
                        // This button goes once the end is reached, and focus must not go with it.
                        const newest = messageIds.at(-1);
                        if (newest !== undefined) focusThreadItem(node, newest, { preventScroll: true });
                        if (node !== null) node.scrollTo({ top: node.scrollHeight, behavior: 'smooth' });
                    }}
                    className={cn(
                        'absolute end-4 bottom-3 flex h-10 w-10 animate-fade-in items-center justify-center rounded-full border border-chat-line bg-chat-surface text-chat-ink-soft shadow-md hover:bg-chat-raised',
                        FOCUS_RING,
                    )}
                >
                    <ArrowDownIcon />
                </button>
            )}
        </div>
    );
}
