import type { Nullable, UUID } from '@iveri/contracts';
import type { ChatAttachment } from '@iveri/contracts/chat';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

import { isUnreachable } from '../client/index.js';
import { useChatContext, useChatRealtime, useChatText } from '../provider/index.js';
import {
    chatQueryKeys,
    useClearUnreadMarkOnOpen,
    useConversation,
    useDeleteMessage,
    useMarkRead,
    useMessages,
    usePinMessage,
    useReaction,
    useSendMessage,
    useUnseenMentions,
} from '../query/index.js';
import {
    conversationHeading,
    describeError,
    requestBanner,
    selectedMessages,
    toggleSelected,
    type ChatMessageWindow,
} from '../util/index.js';

import { CallBanner } from './CallBanner.js';
import { ChatComposer, type ChatComposerProps, type ComposerMode } from './ChatComposer.js';
import { ChatThemeScope } from './ChatThemeScope.js';
import { ConnectionBar } from './ConnectionBar.js';
import { JoinRequestBar } from './JoinRequests.js';
import { Lightbox } from './Lightbox.js';
import { MessageList } from './MessageList.js';
import { PersonDialog } from './PersonDialog.js';
import { PinnedBar } from './PinnedBar.js';
import { ReportDialog, type ReportTarget } from './ReportDialog.js';
import { ScheduledBar } from './ScheduledMessages.js';
import { SelectionBar } from './SelectionBar.js';
import { cn, QUIET_BUTTON } from './style.js';
import { ThreadHeader } from './ThreadHeader.js';
import { ThreadSearchBar } from './ThreadSearchBar.js';
import { TypingLine } from './TypingLine.js';

export interface ChatThreadProps {
    conversationId: UUID;
    /** Shows a back button: a phone showing the inbox and the thread one at a time. */
    onBack?: () => void;
    /** The back button's name, already translated, for an embedding where it leads somewhere else: the ride. */
    backLabel?: string;
    /** What may be attached here; both photos and files by default. See `ChatComposer`. */
    attachmentKinds?: ChatComposerProps['attachmentKinds'];
    /** Whether voice notes can be recorded here. On by default. */
    allowVoice?: boolean;
    /** Whether a group's composer offers a poll. Off by default; see `ChatComposer`. */
    allowPolls?: boolean;
    /** Makes the header open the conversation's details, which the app places (a side panel, a route). */
    onOpenDetails?: () => void;
    /** After leaving or deleting for me, so the app moves away from a conversation that is gone. */
    onGone?: () => void;
    /**
     * Goes to another conversation: from the card of a person somebody passed on. Absent, such a person is drawn and does
     * not open.
     */
    onOpenConversation?: (conversationId: UUID) => void;
    /** A message to open at, highlighted: a search hit. Older pages are loaded until it is found. */
    focusSeq?: number;
    /**
     * Changes when the app asks again for the message `focusSeq` already names (a router's location key), so choosing
     * the same photograph or search hit twice goes to it twice.
     */
    focusKey?: string;
    /** Off for an embedding that draws its own header, a ride screen. */
    showHeader?: boolean;
    autoFocusComposer?: boolean;
    className?: string;
}

const HIGHLIGHT_MS = 1_800;
/** Older pages loaded looking for a message: 2,000 messages back, since a shared photograph may be that old. */
const MAX_JUMP_PAGES = 40;

function nextFrame(): Promise<void> {
    return new Promise((resolve) => {
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
        else setTimeout(resolve, 16);
    });
}

/** The component itself, inside the theme scope the exported one adds. */
function ChatThreadView({
    conversationId,
    onBack,
    backLabel,
    attachmentKinds,
    allowVoice,
    allowPolls,
    onOpenDetails,
    onGone,
    onOpenConversation,
    focusSeq,
    focusKey,
    showHeader = true,
    autoFocusComposer = false,
    className,
}: Readonly<ChatThreadProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, allowSelection } = useChatContext();
    const queryClient = useQueryClient();
    useChatRealtime();

    const conversation = useConversation(conversationId);
    const messages = useMessages(conversationId);
    const markRead = useMarkRead(conversationId);
    useClearUnreadMarkOnOpen(conversation.data);
    const reaction = useReaction(conversationId);
    const deletion = useDeleteMessage(conversationId);
    const pin = usePinMessage(conversationId);
    const sender = useSendMessage(conversationId);

    const [mode, setMode] = useState<Nullable<ComposerMode>>(null);
    const [reporting, setReporting] = useState<Nullable<ReportTarget>>(null);
    const [openPersonId, setOpenPersonId] = useState<Nullable<UUID>>(null);
    const [lightbox, setLightbox] =
        useState<Nullable<{ photos: ChatAttachment[]; index: number; senderName: string }>>(null);
    const [highlightedSeq, setHighlightedSeq] = useState<Nullable<number>>(null);
    const [opened, setOpened] = useState<Nullable<{ id: UUID; seq: number }>>(null);
    const scroller = useRef<HTMLDivElement>(null);
    const jumpedToSeq = useRef<Nullable<number>>(null);
    const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    // My read position is frozen when a conversation opens, so the "new messages" line stays where it was
    // while reading moves it on the server. Adjusted during render, React's pattern for state following a prop.
    if (conversation.data !== undefined && opened?.id !== conversationId) {
        setOpened({ id: conversationId, seq: conversation.data.myLastReadSeq });
    }
    // A different conversation starts without the previous one's reply or edit.
    const [modeFor, setModeFor] = useState(conversationId);
    const [isSearching, setSearching] = useState(false);
    const [selection, setSelection] = useState<Nullable<UUID[]>>(null);
    if (modeFor !== conversationId) {
        setModeFor(conversationId);
        setMode(null);
        setSearching(false);
        setSelection(null);
    }

    const mentions = useUnseenMentions(
        conversation.data,
        messages,
        opened?.seq ?? conversation.data?.myLastReadSeq ?? 0,
    );

    const closeSelection = useCallback((): void => {
        setSelection(null);
        scroller.current?.focus({ preventScroll: true });
    }, []);

    useEffect(
        () => (): void => {
            if (highlightTimer.current !== null) clearTimeout(highlightTimer.current);
        },
        [],
    );

    const jumpTo = useCallback(
        async (seq: number, { keepFocus = false }: { keepFocus?: boolean } = {}): Promise<void> => {
            for (let page = 0; page <= MAX_JUMP_PAGES; page += 1) {
                await nextFrame();
                const node = scroller.current?.querySelector<HTMLElement>(`[data-seq="${seq}"]`);
                if (node !== null && node !== undefined) {
                    node.scrollIntoView({ block: 'center', behavior: 'smooth' });
                    // Read out where it is, and Tab goes on from there. The search bar keeps focus for its next hit.
                    if (!keepFocus) node.focus({ preventScroll: true });
                    jumpedToSeq.current = seq;
                    setHighlightedSeq(seq);
                    if (highlightTimer.current !== null) clearTimeout(highlightTimer.current);
                    highlightTimer.current = setTimeout(() => {
                        setHighlightedSeq(null);
                    }, HIGHLIGHT_MS);

                    return;
                }
                const held = queryClient.getQueryData<ChatMessageWindow>(chatQueryKeys.messages(conversationId));
                const oldest = held?.messages[0]?.seq;
                if (held?.hasOlder !== true || (oldest !== undefined && oldest < seq)) return;
                await messages.loadOlder();
            }
        },
        [conversationId, messages, queryClient],
    );

    // The latest `jumpTo`, read by the effect below so it runs when the target changes, not on every page
    // loaded on the way to it (which would restart the search each time).
    const jumpRef = useRef(jumpTo);
    useEffect(() => {
        jumpRef.current = jumpTo;
    }, [jumpTo]);

    const isReady = !messages.isLoading;
    useEffect(() => {
        if (focusSeq !== undefined && isReady) void jumpRef.current(focusSeq);
    }, [focusSeq, focusKey, conversationId, isReady]);

    // An open conversation stays open when a refresh cannot get through; a refusal (I was removed) still closes it.
    if (conversation.isError && (conversation.data === undefined || !isUnreachable(conversation.error))) {
        return (
            <section
                className={cn(
                    'flex h-full flex-col items-center justify-center gap-3 bg-chat-canvas p-8 text-center',
                    className,
                )}
            >
                <p role="alert" className="text-body text-chat-ink-soft">
                    {conversation.error.status === 404
                        ? t('chat.error.not-found')
                        : describeError(conversation.error, translate)}
                </p>
                <button type="button" className={QUIET_BUTTON} onClick={() => void conversation.refetch()}>
                    {t('chat.common.retry')}
                </button>
            </section>
        );
    }

    if (conversation.data === undefined) {
        return (
            <section aria-busy="true" className={cn('flex h-full flex-col bg-chat-canvas', className)}>
                <span className="sr-only">{t('chat.common.loading')}</span>
                {showHeader && <div className="h-16 border-b border-chat-line bg-chat-surface" />}
                <div className="flex flex-1 flex-col justify-end gap-3 p-5" aria-hidden="true">
                    {['w-2/5', 'w-1/3 self-end', 'w-1/2', 'w-1/4 self-end'].map((width) => (
                        <span
                            key={width}
                            className={cn(
                                'h-10 animate-shimmer rounded-chat-card bg-linear-to-r from-chat-sunken via-chat-raised to-chat-sunken bg-[length:200%_100%]',
                                width,
                            )}
                        />
                    ))}
                </div>
            </section>
        );
    }

    const data = conversation.data;
    const selected = selection === null ? [] : selectedMessages(messages.window.messages, selection);
    const selectedIds = selected.map((message) => message.id);
    const banner = data.isRequest ? requestBanner(data, conversationHeading(data, translate).title) : null;

    return (
        <section className={cn('flex h-full min-h-0 flex-col bg-chat-canvas', className)}>
            {showHeader && (
                <ThreadHeader
                    conversation={data}
                    onBack={onBack}
                    backLabel={backLabel}
                    onOpenDetails={onOpenDetails}
                    onGone={onGone}
                    onSearch={() => {
                        jumpedToSeq.current = null;
                        setSearching(true);
                    }}
                />
            )}

            {showHeader && isSearching && (
                <ThreadSearchBar
                    conversationId={data.id}
                    onJumpTo={(seq) => {
                        void jumpTo(seq, { keepFocus: true });
                    }}
                    onClose={() => {
                        setSearching(false);
                        // From the bar, which is gone, to the message it found last.
                        const found = scroller.current?.querySelector<HTMLElement>(
                            `[data-seq="${jumpedToSeq.current ?? ''}"]`,
                        );
                        (found ?? scroller.current)?.focus({ preventScroll: true });
                    }}
                />
            )}

            <ConnectionBar withHint />

            {data.isGroup && <CallBanner conversationId={data.id} />}

            <JoinRequestBar conversation={data} onOpenDetails={onOpenDetails} />

            <PinnedBar
                pinned={data.pinnedMessages}
                canUnpin={data.canPinMessages}
                onJumpTo={(seq) => {
                    void jumpTo(seq);
                }}
                onUnpin={(messageId) => {
                    // The bar goes with the last pinned message, and the button that was pressed with it.
                    scroller.current?.focus({ preventScroll: true });
                    pin.mutate({ messageId, pinned: false });
                }}
            />

            {banner !== null && (
                <div className="border-b border-chat-line bg-chat-surface px-4 py-3 sm:px-6">
                    <p className="text-label font-semibold text-chat-ink">{t(banner.title.key, banner.title.values)}</p>
                    <p className="mt-0.5 text-small text-chat-muted">{t(banner.body.key)}</p>
                </div>
            )}

            {messages.isError && messages.items.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
                    <p role="alert" className="text-body text-chat-ink-soft">
                        {t('chat.thread.error')}
                    </p>
                    <button type="button" className={QUIET_BUTTON} onClick={messages.refetch}>
                        {t('chat.common.retry')}
                    </button>
                </div>
            ) : (
                <MessageList
                    conversation={data}
                    messages={messages}
                    openedLastReadSeq={opened?.seq ?? data.myLastReadSeq}
                    highlightedSeq={highlightedSeq}
                    scrollerRef={scroller}
                    onReadUpTo={(seq) => {
                        // A request is not marked read until it is accepted (the server keeps its sender from
                        // seeing it was read), so nothing is reported while it is one.
                        if (!data.isRequest && seq > data.myLastReadSeq) markRead(seq);
                    }}
                    onReply={(message) => {
                        setMode({ type: 'reply', message });
                    }}
                    onEdit={(message) => {
                        setMode({ type: 'edit', message });
                    }}
                    onReport={(message) => {
                        setReporting({ kind: 'message', messageId: message.id });
                    }}
                    onPin={(messageId, pinned) => {
                        pin.mutate({ messageId, pinned });
                    }}
                    onReact={(messageId, emoji) => {
                        reaction.mutate({ messageId, emoji });
                    }}
                    onDelete={(messageId, scope) => deletion.mutateAsync({ messageId, scope })}
                    onJumpTo={(seq) => {
                        void jumpTo(seq);
                    }}
                    mentions={mentions}
                    onOpenPhoto={(photos, index, senderName) => {
                        setLightbox({ photos, index, senderName });
                    }}
                    onOpenPerson={onOpenConversation === undefined ? undefined : setOpenPersonId}
                    onRetry={(clientMessageId) => {
                        void sender.retry(clientMessageId);
                    }}
                    onDiscard={sender.discard}
                    onSelect={
                        allowSelection
                            ? (messageId): void => {
                                  setSelection([messageId]);
                              }
                            : undefined
                    }
                    selectedIds={selection === null ? null : selectedIds}
                    onToggleSelected={(messageId) => {
                        setSelection(toggleSelected(selectedIds, messageId));
                    }}
                />
            )}

            <TypingLine conversationId={conversationId} conversation={data} />
            {selection !== null && <SelectionBar conversation={data} selected={selected} onClose={closeSelection} />}
            {/* Hidden rather than taken away, so what was being written, its attachments and a recording stay. */}
            <div className={selection === null ? 'contents' : 'hidden'}>
                <ScheduledBar key={`scheduled-${conversationId}`} conversation={data} />
                <ChatComposer
                    key={conversationId}
                    conversation={data}
                    mode={mode}
                    onModeChange={setMode}
                    autoFocus={autoFocusComposer}
                    attachmentKinds={attachmentKinds}
                    allowVoice={allowVoice}
                    allowPolls={allowPolls}
                />
            </div>

            {reporting !== null && (
                <ReportDialog
                    target={reporting}
                    onClose={() => {
                        setReporting(null);
                    }}
                />
            )}
            {openPersonId !== null && onOpenConversation !== undefined && (
                <PersonDialog
                    userId={openPersonId}
                    onOpenConversation={(id) => {
                        setOpenPersonId(null);
                        onOpenConversation(id);
                    }}
                    onClose={() => {
                        setOpenPersonId(null);
                    }}
                />
            )}
            {lightbox !== null && (
                <Lightbox
                    photos={lightbox.photos}
                    startIndex={lightbox.index}
                    senderName={lightbox.senderName}
                    onClose={() => {
                        setLightbox(null);
                    }}
                />
            )}
        </section>
    );
}

/**
 * One conversation: its header, its messages, who is typing, and the composer.
 *
 * Holds the realtime connection while mounted and falls back to polling without it. Reports reading
 * when the newest message is on screen and the page is visible, never merely because it was loaded.
 *
 * Drawn in the `ChatProvider` theme, when there is one.
 */
export function ChatThread(props: Readonly<ChatThreadProps>): React.JSX.Element {
    return (
        <ChatThemeScope>
            <ChatThreadView {...props} />
        </ChatThemeScope>
    );
}
