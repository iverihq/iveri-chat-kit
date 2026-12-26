import type { Nullable, UUID } from '@iveri/contracts';
import { CHAT_MESSAGE_MAX_LENGTH, ChatAttachmentKind } from '@iveri/contracts/chat';
import type { ChatAttachment, ChatConversation, ChatMessage, ChatReplyPreview } from '@iveri/contracts/chat';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { useEffect, useRef, useState } from 'react';

import type { ChatDeleteScope } from '../client/index.js';
import { useChatContext, useChatText } from '../provider/index.js';
import {
    contactMessage,
    describeError,
    formatMessageTime,
    formatScheduledTime,
    heardText,
    isSelectable,
    messageExcerpt,
    messagePermissions,
    personName,
    replyExcerpt,
    senderNameOf,
    type ChatReadState,
    type ChatThreadItem,
} from '../util/index.js';

import { ChecklistCard } from './ChecklistCard.js';
import { ContactCard } from './ContactCard.js';
import { EventCard } from './EventCard.js';
import { BellIcon, BlockIcon, CheckIcon, ForwardMessageIcon, StarFilledIcon } from './icons.js';
import { MessageActions } from './MessageActions.js';
import { MessageAttachments } from './MessageAttachments.js';
import { MessageText } from './MessageText.js';
import { PollCard } from './PollCard.js';
import { clippingBox, roomBeside } from './popover-fit.js';
import { ReactionBar } from './ReactionBar.js';
import { ReactorsDialog } from './ReactorsDialog.js';
import { ReadMark } from './ReadMark.js';
import { cn, FOCUS_RING } from './style.js';
import { MESSAGE_TOOLBAR, SELECT_TARGET, THREAD_ITEM } from './use-message-focus.js';

/** Where a bubble sits in its run, which decides which corners tuck in toward the sender's side. */
export type BubblePosition = 'single' | 'first' | 'middle' | 'last';

const OWN_CORNERS: Record<BubblePosition, string> = {
    single: '',
    first: 'rounded-ee-[5px]',
    middle: 'rounded-e-[5px]',
    last: 'rounded-se-[5px]',
};

const OTHER_CORNERS: Record<BubblePosition, string> = {
    single: '',
    first: 'rounded-es-[5px]',
    middle: 'rounded-s-[5px]',
    last: 'rounded-ss-[5px]',
};

const LONG_PRESS_MS = 450;

/** A press that moves further than this is a scroll, not a tap or a long press. */
const PRESS_SLOP_PX = 4;

/** What a tap on a message leaves alone: it already does something of its own (a link, a photo, a vote, a quote). */
const OWN_TAP_TARGETS =
    'a, button, input, label, textarea, select, audio, video, [role="button"], [contenteditable="true"]';

/**
 * Whether a press comes from a pointer that cannot hover, which is what a tap stands in for: a finger or a pen, or any
 * pointer on a screen that has no hover at all. A mouse keeps hovering, as it always did.
 */
function pressCannotHover(pointerType: string): boolean {
    if (pointerType === 'touch' || pointerType === 'pen') return true;

    return typeof window.matchMedia === 'function' && window.matchMedia('(hover: none)').matches;
}

/** Where the actions toolbar sits: beside the bubble when there is room, else above it, else below it. */
type ToolbarSide = 'beside' | 'above' | 'below';

/** The toolbar's width plus the padding that bridges it to the bubble, before it has been measured. */
const TOOLBAR_FALLBACK_WIDTH_PX = 120;

export interface MessageBubbleProps {
    item: ChatThreadItem;
    conversation: ChatConversation;
    position: BubblePosition;
    readState: ChatReadState | null;
    isHighlighted: boolean;
    now: Date;
    onReply: (message: ChatMessage) => void;
    onEdit: (message: ChatMessage) => void;
    onReport: (message: ChatMessage) => void;
    onPin?: (messageId: UUID, pinned: boolean) => void;
    onReact: (messageId: UUID, emoji: Nullable<string>) => void;
    onDelete: (messageId: UUID, scope: ChatDeleteScope) => Promise<void>;
    onJumpTo: (seq: number) => void;
    onOpenPhoto: (photos: ChatAttachment[], index: number) => void;
    /** Opens the card of a person somebody passed on. */
    onOpenPerson?: (userId: UUID) => void;
    onRetry: (clientMessageId: UUID) => void;
    onDiscard: (clientMessageId: UUID) => void;
    onMediaLoad?: () => void;
    /** Starts choosing several messages with this one. Absent, it is not offered. */
    onSelect?: (messageId: UUID) => void;
    /** Set while messages are being chosen: a press chooses this one or lets it go, and does nothing else. */
    selection?: BubbleSelection;
    /** The one message Tab stops at; the arrows go to the others. */
    isCurrent?: boolean;
}

export interface BubbleSelection {
    isSelected: boolean;
    /** The selection is full, and this one is not in it. */
    isDisabled: boolean;
    onToggle: (messageId: UUID) => void;
}

function ReplyQuote({
    reply,
    isOwn,
    onJumpTo,
}: Readonly<{ reply: ChatReplyPreview; isOwn: boolean; onJumpTo: (seq: number) => void }>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const name = senderNameOf(reply, translate) ?? '';

    return (
        <button
            type="button"
            onClick={() => {
                onJumpTo(reply.seq);
            }}
            aria-label={t('chat.message.reply-quote', { name })}
            className={cn(
                'mb-1.5 flex w-full min-w-40 flex-col rounded-chat-control border-s-[3px] border-chat-accent px-2.5 py-1.5 text-start transition-colors duration-fast',
                isOwn ? 'bg-chat-surface/70 hover:bg-chat-surface' : 'bg-chat-canvas hover:bg-chat-raised',
                FOCUS_RING,
            )}
        >
            <span className="truncate text-caption font-semibold text-chat-accent">{name}</span>
            <span
                className={cn(
                    'line-clamp-2 text-small',
                    reply.isDeleted ? 'text-chat-faint italic' : 'text-chat-muted',
                )}
            >
                {replyExcerpt(reply, translate)}
            </span>
        </button>
    );
}

/**
 * Covers the bubble and the empty gutter beside it while messages are being chosen, so a link, a photo or a vote under
 * the finger chooses the message instead. The tick sits in the gutter, which every message has, so nothing moves.
 */
function SelectTarget({
    label,
    isOwn,
    selection,
    messageId,
    isCurrent,
}: Readonly<{
    label: string;
    isOwn: boolean;
    selection: BubbleSelection;
    messageId: UUID;
    isCurrent: boolean;
}>): React.JSX.Element {
    return (
        <button
            type="button"
            role="checkbox"
            {...{ [SELECT_TARGET]: '' }}
            tabIndex={isCurrent ? 0 : -1}
            aria-checked={selection.isSelected}
            aria-label={label}
            disabled={selection.isDisabled}
            onClick={() => {
                selection.onToggle(messageId);
            }}
            className={cn(
                'absolute inset-y-0 z-10 flex cursor-pointer items-center rounded-chat-card disabled:cursor-default',
                isOwn ? '-start-9 end-0 justify-start ps-1' : 'start-0 -end-9 justify-end pe-1',
                FOCUS_RING,
            )}
        >
            <span
                aria-hidden="true"
                className={cn(
                    'flex h-5.5 w-5.5 items-center justify-center rounded-full border-2 transition-colors duration-fast',
                    selection.isSelected
                        ? 'border-chat-accent bg-chat-accent text-chat-accent-ink'
                        : 'border-chat-line-strong bg-chat-surface',
                    selection.isDisabled && 'opacity-40',
                )}
            >
                {selection.isSelected && <CheckIcon className="h-3 w-3" />}
            </span>
        </button>
    );
}

/**
 * One message in a thread, confirmed or still on its way.
 *
 * Mine sit on the end side in the accent's soft wash; everybody else's on the start side, white with a
 * hairline. Consecutive bubbles from one sender tuck their sender-side corners in, so a run reads as one
 * turn of speech. Actions appear on hover or focus, and from a right click or a long press, which is what
 * a phone offers instead of hovering.
 */
export function MessageBubble({
    item,
    conversation,
    position,
    readState,
    isHighlighted,
    now,
    onReply,
    onEdit,
    onReport,
    onPin,
    onReact,
    onDelete,
    onJumpTo,
    onOpenPhoto,
    onOpenPerson,
    onRetry,
    onDiscard,
    onMediaLoad,
    onSelect,
    selection,
    isCurrent = false,
}: Readonly<MessageBubbleProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone, currentUserId, allowStars, allowReminders, showWhoReacted, allowVoiceExtras } =
        useChatContext();
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [isShowingReactors, setIsShowingReactors] = useState(false);
    const [toolbarSide, setToolbarSide] = useState<ToolbarSide>('beside');
    // Where a finger cannot hover, a tap shows the toolbar and a tap anywhere else hides it again.
    const [isRevealed, setIsRevealed] = useState(false);
    const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const isTapping = useRef(false);
    const root = useRef<HTMLDivElement>(null);
    const bubble = useRef<HTMLDivElement>(null);
    const toolbar = useRef<HTMLDivElement>(null);

    const message = item.type === 'message' ? item.message : null;
    const pending = item.type === 'pending' ? item.pending : null;
    const isOwn = message?.isOwn ?? true;
    const body = message?.body ?? pending?.body ?? null;
    const attachments = message?.attachments ?? pending?.attachments ?? [];
    const replyTo = message?.replyTo ?? pending?.replyTo ?? null;
    const sentAt = message?.sentAt ?? pending?.createdAt ?? now.toISOString();
    const sender = message?.sender ?? null;
    const senderName = sender === null ? t('chat.common.you') : personName(sender, translate);
    const isDeleted = message?.isDeleted ?? false;
    const poll = message?.poll ?? null;
    const event = message?.event ?? null;
    const checklist = message?.checklist ?? null;
    const contact = contactMessage(message);
    const isPhotoOnly =
        !isDeleted &&
        (body === null || body.length === 0) &&
        replyTo === null &&
        attachments.length > 0 &&
        attachments.every((attachment) => attachment.kind === ChatAttachmentKind.PHOTO);
    const permissions = message === null ? null : messagePermissions(message, conversation, now);
    const isSelecting = selection !== undefined;
    const canSelect = message !== null && isSelectable(message);
    const hasCheckbox = selection !== undefined && canSelect && !selection.isDisabled;

    // Measured whenever the toolbar is about to show: beside the bubble (to the left of mine, to the right of
    // everybody else's) where the thread has room for it, otherwise above the bubble, or below it when the bubble is
    // at the thread's top edge. Never over the bubble's own text.
    const placeToolbar = (): void => {
        const node = bubble.current;
        if (node === null) return;
        const width = toolbar.current?.offsetWidth ?? TOOLBAR_FALLBACK_WIDTH_PX;
        const height = toolbar.current?.offsetHeight ?? 0;
        let next: ToolbarSide = 'beside';
        if (roomBeside(node, isOwn ? 'start' : 'end') < width) {
            next = node.getBoundingClientRect().top - clippingBox(node).top >= height ? 'above' : 'below';
        }
        if (next !== toolbarSide) setToolbarSide(next);
    };

    const openMenu = (): void => {
        isTapping.current = false;
        placeToolbar();
        setIsMenuOpen(true);
    };

    // The menu holds everything the toolbar does but the reaction, which is one Tab further on.
    const onKeyDown = (event: KeyboardEvent): void => {
        if (event.target !== root.current || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        if (permissions !== null && !isSelecting && !isDeleted) openMenu();
    };

    const cancelPress = (): void => {
        isTapping.current = false;
        if (pressTimer.current !== null) clearTimeout(pressTimer.current);
        pressTimer.current = null;
    };

    const onPointerDown = (event: ReactPointerEvent): void => {
        if (permissions === null || isSelecting || !pressCannotHover(event.pointerType)) return;
        cancelPress();
        isTapping.current = true;
        if (event.pointerType === 'touch') pressTimer.current = setTimeout(openMenu, LONG_PRESS_MS);
    };

    const onPointerUp = (event: ReactPointerEvent): void => {
        const wasTap = isTapping.current;
        cancelPress();
        if (!wasTap || isDeleted) return;
        const target = event.target as Element;
        // A press on the toolbar is the toolbar's own; a link, a photo or a vote does what it does.
        if (toolbar.current?.contains(target) === true || target.closest(OWN_TAP_TARGETS) !== null) return;
        if (!isRevealed) placeToolbar();
        setIsRevealed(!isRevealed);
    };

    // A press anywhere outside this message hides its toolbar, so only the message last tapped shows one.
    useEffect(() => {
        if (!isRevealed) return undefined;
        const hide = (event: PointerEvent): void => {
            if (root.current !== null && !root.current.contains(event.target as Node)) setIsRevealed(false);
        };
        document.addEventListener('pointerdown', hide, true);

        return (): void => {
            document.removeEventListener('pointerdown', hide, true);
        };
    }, [isRevealed]);

    const reminderLabel =
        message?.remindAt === null || message?.remindAt === undefined
            ? undefined
            : t('chat.message.reminder', {
                  when: formatScheduledTime(message.remindAt, translate, { locale, timeZone, now }),
              });

    const meta = (
        <span
            className={cn(
                'flex items-center justify-end gap-1.5 text-2xs tabular-nums',
                isPhotoOnly
                    ? 'absolute end-2 bottom-2 rounded-full bg-chat-ink/55 px-2 py-0.5 text-white'
                    : 'mt-0.5 text-chat-faint',
            )}
        >
            {message?.editedAt !== null && message?.editedAt !== undefined && !isDeleted && (
                <span>{t('chat.message.edited')}</span>
            )}
            {allowStars && message?.isStarred === true && !isDeleted && (
                <span role="img" aria-label={t('chat.message.starred')} title={t('chat.message.starred')}>
                    <StarFilledIcon className="h-3 w-3" />
                </span>
            )}
            {allowReminders && message?.remindAt !== null && message?.remindAt !== undefined && !isDeleted && (
                <span role="img" aria-label={reminderLabel} title={reminderLabel}>
                    <BellIcon className="h-3 w-3" />
                </span>
            )}
            <time dateTime={sentAt}>{formatMessageTime(sentAt, { locale, timeZone })}</time>
            {readState !== null && <ReadMark state={readState} isTabStop={isCurrent} />}
        </span>
    );

    return (
        <div
            ref={root}
            data-seq={message?.seq}
            data-revealed={isRevealed ? 'true' : undefined}
            data-message-id={message?.id}
            {...(message === null
                ? {}
                : {
                      [THREAD_ITEM]: message.id,
                      role: 'group',
                      'aria-label': `${senderName}. ${messageExcerpt(message, translate, CHAT_MESSAGE_MAX_LENGTH)}. ${formatMessageTime(sentAt, { locale, timeZone })}`,
                      tabIndex: isCurrent && !hasCheckbox ? 0 : -1,
                      onKeyDown,
                  })}
            className={cn(
                'group/message relative flex w-fit max-w-full flex-col rounded-chat-card',
                FOCUS_RING,
                isOwn ? 'items-end self-end' : 'items-start',
            )}
            onContextMenu={(event) => {
                if (permissions === null || isSelecting) return;
                event.preventDefault();
                openMenu();
            }}
            onPointerEnter={placeToolbar}
            onFocus={placeToolbar}
            onPointerDown={onPointerDown}
            onPointerUp={onPointerUp}
            onPointerCancel={cancelPress}
            onPointerLeave={cancelPress}
            onPointerMove={(event) => {
                if (
                    event.pointerType !== 'mouse' &&
                    (Math.abs(event.movementX) > PRESS_SLOP_PX || Math.abs(event.movementY) > PRESS_SLOP_PX)
                ) {
                    cancelPress();
                }
            }}
        >
            <div
                ref={bubble}
                className={cn(
                    'relative max-w-full rounded-chat-card border transition-shadow duration-normal',
                    isPhotoOnly ? 'p-1' : 'px-3.5 pt-2 pb-1.5',
                    isDeleted
                        ? 'border-dashed border-chat-line-strong bg-transparent'
                        : isOwn
                          ? 'border-chat-bubble-own-line bg-chat-bubble-own'
                          : 'border-chat-bubble-other-line bg-chat-bubble-other shadow-sm',
                    (pending?.status === 'sending' || pending?.status === 'waiting') && 'opacity-75',
                    pending?.status === 'failed' && 'border-critical/50',
                    (isOwn ? OWN_CORNERS : OTHER_CORNERS)[position],
                    selection?.isSelected === true && 'border-chat-accent',
                    isHighlighted && 'ring-2 ring-chat-accent ring-offset-2 ring-offset-chat-canvas',
                )}
            >
                {isDeleted ? (
                    <p className="flex items-center gap-1.5 text-small text-chat-muted italic">
                        <BlockIcon className="h-4 w-4" />
                        {t('chat.message.deleted')}
                    </p>
                ) : (
                    <>
                        {message?.isForwarded === true && (
                            <p className="mb-1 flex items-center gap-1 text-caption text-chat-muted italic">
                                <ForwardMessageIcon className="h-3.5 w-3.5" />
                                {t('chat.message.forwarded')}
                            </p>
                        )}
                        {replyTo !== null && <ReplyQuote reply={replyTo} isOwn={isOwn} onJumpTo={onJumpTo} />}
                        {attachments.length > 0 && (
                            <div className={cn(body !== null && body.length > 0 && 'mb-1.5')}>
                                <MessageAttachments
                                    attachments={attachments}
                                    senderName={senderName}
                                    isOwn={isOwn}
                                    onOpenPhoto={onOpenPhoto}
                                    message={message}
                                    heard={
                                        allowVoiceExtras && message !== null
                                            ? heardText(message, conversation, translate)
                                            : null
                                    }
                                    onMediaLoad={onMediaLoad}
                                />
                            </div>
                        )}
                        {message !== null && poll !== null && (
                            <PollCard message={{ ...message, poll }} canVote={permissions?.canReact === true} />
                        )}
                        {message !== null && event !== null && <EventCard message={{ ...message, event }} />}
                        {message !== null && checklist !== null && (
                            <ChecklistCard message={{ ...message, checklist }} />
                        )}
                        {contact !== null && <ContactCard message={contact} onOpenPerson={onOpenPerson} />}
                        {body !== null &&
                            body.length > 0 &&
                            poll === null &&
                            event === null &&
                            checklist === null &&
                            contact === null && (
                                <MessageText
                                    text={body}
                                    mentions={message?.mentions ?? pending?.mentions ?? []}
                                    meId={currentUserId ?? null}
                                />
                            )}
                    </>
                )}
                {meta}
                {selection !== undefined && message !== null && canSelect && (
                    <SelectTarget
                        label={`${senderName}. ${messageExcerpt(message, translate)}`}
                        isOwn={isOwn}
                        selection={selection}
                        messageId={message.id}
                        isCurrent={isCurrent}
                    />
                )}
                {message !== null && permissions !== null && !isDeleted && !isSelecting && (
                    // The padding, not a margin, bridges the toolbar to the bubble, so a pointer travelling from one
                    // to the other never leaves the message and the toolbar stays.
                    <div
                        ref={toolbar}
                        {...{ [MESSAGE_TOOLBAR]: '' }}
                        className={cn(
                            // Raised while in use: the toolbar is its own stacking context (it is translated), so an
                            // open menu or picker would otherwise sit under the next message's toolbar.
                            'absolute z-20 transition-opacity duration-fast focus-within:z-30 [@media(hover:hover)]:group-hover/message:z-30',
                            toolbarSide === 'beside' &&
                                cn('top-1/2 -translate-y-1/2', isOwn ? 'end-full pe-2' : 'start-full ps-2'),
                            toolbarSide === 'above' && cn('bottom-full pb-1', isOwn ? 'end-0' : 'start-0'),
                            toolbarSide === 'below' && cn('top-full pt-1', isOwn ? 'end-0' : 'start-0'),
                            isMenuOpen || isRevealed
                                ? 'z-30 opacity-100'
                                : 'pointer-events-none opacity-0 group-focus-within/message:pointer-events-auto group-focus-within/message:opacity-100 [@media(hover:hover)]:group-hover/message:pointer-events-auto [@media(hover:hover)]:group-hover/message:opacity-100',
                        )}
                    >
                        <MessageActions
                            message={message}
                            permissions={permissions}
                            isMenuOpen={isMenuOpen}
                            onMenuOpenChange={setIsMenuOpen}
                            isTabStop={isCurrent}
                            onReply={() => {
                                onReply(message);
                            }}
                            onReact={(emoji) => {
                                onReact(message.id, emoji);
                            }}
                            onEdit={() => {
                                onEdit(message);
                            }}
                            onDelete={(scope) => onDelete(message.id, scope)}
                            onReport={() => {
                                onReport(message);
                            }}
                            onSelect={
                                onSelect === undefined || !canSelect
                                    ? undefined
                                    : (): void => {
                                          setIsRevealed(false);
                                          onSelect(message.id);
                                      }
                            }
                            onShowReactors={() => {
                                setIsShowingReactors(true);
                            }}
                            onPin={
                                onPin === undefined
                                    ? undefined
                                    : (pinned): void => {
                                          onPin(message.id, pinned);
                                      }
                            }
                        />
                    </div>
                )}
            </div>

            {message !== null && (
                <ReactionBar
                    reactions={message.reactions}
                    isOwn={isOwn}
                    disabled={permissions?.canReact !== true || isSelecting}
                    isTabStop={isCurrent}
                    onReact={(emoji) => {
                        onReact(message.id, emoji);
                    }}
                    onShowReactors={
                        showWhoReacted && !isDeleted && !isSelecting
                            ? (): void => {
                                  setIsShowingReactors(true);
                              }
                            : undefined
                    }
                />
            )}
            {isShowingReactors && message !== null && (
                <ReactorsDialog
                    message={message}
                    onClose={() => {
                        setIsShowingReactors(false);
                    }}
                />
            )}

            {pending?.status === 'waiting' && (
                <div className="mt-1 flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-caption">
                    <span className="text-chat-muted">{t('chat.message.waiting')}</span>
                    <button
                        type="button"
                        onClick={() => {
                            onDiscard(pending.clientMessageId);
                        }}
                        className={cn('font-medium text-chat-link hover:underline', FOCUS_RING)}
                    >
                        {t('chat.message.discard')}
                    </button>
                </div>
            )}
            {pending?.status === 'failed' && (
                <div role="alert" className="mt-1 flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-caption">
                    <span className="text-critical">
                        {t('chat.message.failed')}
                        {pending.error !== null && ` · ${describeError(pending.error, translate)}`}
                    </span>
                    <button
                        type="button"
                        onClick={() => {
                            onRetry(pending.clientMessageId);
                        }}
                        className={cn('font-semibold text-chat-link hover:underline', FOCUS_RING)}
                    >
                        {t('chat.common.retry')}
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            onDiscard(pending.clientMessageId);
                        }}
                        className={cn('font-medium text-chat-muted hover:text-chat-ink', FOCUS_RING)}
                    >
                        {t('chat.message.discard')}
                    </button>
                </div>
            )}
        </div>
    );
}
