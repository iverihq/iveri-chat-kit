import type { Nullable, UUID } from '@iveri/contracts';
import {
    CHAT_QUICK_REACTIONS,
    CHAT_SELECTED_MESSAGES,
    ChatCallKind,
    ChatParticipantStatus,
    ChatReportReason,
    ChatReportTarget,
} from '@iveri/contracts/chat';
import type { ChatAttachment, ChatMessage } from '@iveri/contracts/chat';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    FlatList,
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    useWindowDimensions,
    View,
} from 'react-native';

import { useChatCallController, useChatContext, useChatRealtime, useChatText, useNow } from '../provider/index.js';
import {
    useClearUnreadMarkOnOpen,
    useConversation,
    useDeleteMessage,
    useMarkRead,
    useMessages,
    usePinMessage,
    useStarMessage,
    useReaction,
    useReport,
    useSendMessage,
    useTypingPeople,
    useUnseenMentions,
} from '../query/index.js';
import {
    conversationHeading,
    describeError,
    firstUnreadKey,
    formatDayLabel,
    formatLastActive,
    formatMessageTime,
    itemSentAt,
    groupMessages,
    isSelectable,
    messageExcerpt,
    messagePermissions,
    myReaction,
    personName,
    quotedEvent,
    readStateOf,
    requestBanner,
    replyExcerpt,
    selectedMessages,
    selectionPermissions,
    shouldPinToNewest,
    systemNoticeText,
    threadRows,
    toggleSelected,
    typingText,
    type ChatThreadRow,
} from '../util/index.js';

import { ArrivingMessages } from './ArrivingMessages.js';
import { CallBanner } from './CallBanner.js';
import { ChatComposer, type NativeComposerMode } from './ChatComposer.js';
import { ChatText } from './ChatText.js';
import { ConnectionBar } from './ConnectionBar.js';
import { DeleteMessagesSheet } from './DeleteMessagesSheet.js';
import { ForwardSheet } from './ForwardSheet.js';
import { JoinRequestBar } from './JoinRequests.js';
import { MessageBubble } from './MessageBubble.js';
import { NameWithLabel } from './NameWithLabel.js';
import { useChatNative } from './native-context.js';
import { PhotoViewer } from './PhotoViewer.js';
import { ReactorsSheet } from './ReactorsSheet.js';
import { ReminderSheet } from './ReminderSheet.js';
import { ScheduledBar } from './ScheduledMessages.js';
import { SelectionBar } from './SelectionBar.js';
import { StatusLineText } from './StatusLineText.js';
import { ThreadJumps } from './ThreadJumps.js';
import { ThreadSearchBar } from './ThreadSearchBar.js';

/** How long a message somebody jumped to stays tinted. */
const HIGHLIGHT_MS = 1_800;
/** How far back somebody has read before a way down to the newest message is offered. */
const AWAY_FROM_NEWEST = 240;
/** Half of a message on screen is a message seen. */
const IN_VIEW = { itemVisiblePercentThreshold: 50 };
/** How many older pages a jump loads looking for its message before giving up: 2,000 messages back. */
const MAX_JUMP_PAGES = 40;

function nextFrame(): Promise<void> {
    return new Promise((resolve) => {
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
        else setTimeout(resolve, 16);
    });
}

export interface ChatThreadScreenProps {
    conversationId: UUID;
    /** Draws a back control in the header. Off when the app's own navigator draws one. */
    onBack?: () => void;
    /** The back control's name, already translated: "Back to the ride" in an embedding. */
    backLabel?: string;
    showHeader?: boolean;
    /** Opens the conversation's details (members, settings), drawn by the app as its own screen. */
    onOpenDetails?: () => void;
    /** Opens the app's own screen of a person somebody passed on. Absent, such a person is drawn and does not open. */
    onOpenPerson?: (userId: UUID) => void;
    /** Whether a group's composer offers a poll. Off by default: `chat-api` takes polls only in Baasi's groups. */
    allowPolls?: boolean;
    /** A message to open the conversation at: a starred message, a search hit, a shared photograph. */
    focusSeq?: number;
    /** Changes when the app asks again for the message `focusSeq` already names. See the web `ChatThread`. */
    focusKey?: string;
}

type Sheet =
    | { type: 'actions'; message: ChatMessage }
    | { type: 'report'; message: ChatMessage }
    | { type: 'forward'; messages: readonly ChatMessage[] }
    | { type: 'delete' }
    | { type: 'reactors'; message: ChatMessage }
    | { type: 'remind'; message: ChatMessage }
    | {
          type: 'photo';
          photos: readonly ChatAttachment[];
          startIndex: number;
          senderName: string;
          when: string;
          caption: Nullable<string>;
      };

/**
 * One conversation on a phone. An inverted list, so the newest message sits above the composer and the
 * keyboard pushes the conversation up rather than covering it; a long press opens a message's actions in
 * a sheet; reaching the top loads older messages.
 */
export function ChatThreadScreen({
    conversationId,
    onBack,
    backLabel,
    showHeader = true,
    onOpenDetails,
    onOpenPerson,
    allowPolls = false,
    focusSeq,
    focusKey,
}: Readonly<ChatThreadScreenProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone, currentUserId, allowStars, allowReminders, showWhoReacted, allowSelection } =
        useChatContext();
    const { theme, capabilities } = useChatNative();
    const c = theme.color;
    const now = useNow();
    useChatRealtime();
    const conversation = useConversation(conversationId);
    const messages = useMessages(conversationId);
    const markRead = useMarkRead(conversationId);
    useClearUnreadMarkOnOpen(conversation.data);
    const reaction = useReaction(conversationId);
    const deletion = useDeleteMessage(conversationId);
    const pin = usePinMessage(conversationId);
    const star = useStarMessage(conversationId);
    const [pinIndex, setPinIndex] = useState(0);
    const sender = useSendMessage(conversationId);
    const report = useReport();
    const typing = useTypingPeople(conversationId);
    const [mode, setMode] = useState<Nullable<NativeComposerMode>>(null);
    const [sheet, setSheet] = useState<Nullable<Sheet>>(null);
    const screenSize = useWindowDimensions();
    const [opened, setOpened] = useState<Nullable<{ id: UUID; seq: number }>>(null);
    const [searchingIn, setSearchingIn] = useState<Nullable<UUID>>(null);
    const isSearching = searchingIn === conversationId;
    const [selection, setSelection] = useState<Nullable<{ conversationId: UUID; messageIds: UUID[] }>>(null);
    const isSelecting = selection?.conversationId === conversationId;
    const closeSelection = useCallback((): void => {
        setSelection(null);
    }, []);
    const [highlightedSeq, setHighlightedSeq] = useState<Nullable<number>>(null);
    const highlightTimer = useRef<Nullable<ReturnType<typeof setTimeout>>>(null);
    const data = conversation.data;
    const calls = useChatCallController();

    const list = useRef<FlatList<ChatThreadRow>>(null);
    const atNewest = useRef(true);
    const previousNewestKey = useRef<Nullable<string>>(null);
    const [isAwayFromNewest, setIsAwayFromNewest] = useState(false);

    if (data !== undefined && opened?.id !== conversationId) setOpened({ id: conversationId, seq: data.myLastReadSeq });

    const rows = useMemo(() => {
        if (data === undefined) return [];
        const dividerKey = firstUnreadKey(messages.items, opened?.seq ?? data.myLastReadSeq);
        const others = data.participants.filter(
            (participant) => !participant.isMe && participant.status === ChatParticipantStatus.ACTIVE,
        );
        const sections = groupMessages(messages.items, {
            myUserId: currentUserId ?? null,
            timeZone,
            breakBefore: dividerKey,
        });

        return threadRows(sections, {
            dividerKey,
            showsSenders: data.isGroup || others.length > 1,
        }).reverse();
    }, [data, messages.items, opened, currentUserId, timeZone]);

    const mentions = useUnseenMentions(data, messages, opened?.seq ?? data?.myLastReadSeq ?? 0);
    const visibleSeqs = useRef<number[]>([]);
    // Asked again when either changes: a message can be on screen before it is known to name me, and the other way round.
    const reportSeen = useRef<() => void>(() => undefined);
    useEffect(() => {
        reportSeen.current = (): void => {
            const now = mentions.seqs.filter((seq) => visibleSeqs.current.includes(seq));
            if (now.length > 0) mentions.markSeen(now);
        };
        reportSeen.current();
    }, [mentions]);
    // One function for the life of the screen: a list on a phone refuses another once it is drawn.
    const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: { item: ChatThreadRow }[] }) => {
        visibleSeqs.current = viewableItems.flatMap(({ item: row }) =>
            row.type === 'message' && row.item.type === 'message' ? [row.item.message.seq] : [],
        );
        reportSeen.current();
    }, []);

    // The list is inverted, so offset 0 is the newest message. Kept there explicitly when the newest row
    // changes and the reader was at the bottom or sent it: a list that only relies on the platform keeping
    // its offset was seen in the web build to jump to the oldest message after a send.
    useEffect(() => {
        const newest = rows.find(
            (row): row is Extract<ChatThreadRow, { item: unknown }> => row.type === 'message' || row.type === 'notice',
        );
        const newestKey = newest?.key ?? null;
        const item = newest?.item ?? null;
        const newestIsOwn = item !== null && (item.type === 'pending' || item.message.isOwn);
        if (
            shouldPinToNewest({
                previousNewestKey: previousNewestKey.current,
                newestKey,
                wasAtNewest: atNewest.current,
                newestIsOwn,
            })
        ) {
            // Not animated: the new message has to be on screen in the very next paint, not after a glide.
            list.current?.scrollToOffset({ offset: 0, animated: false });
            atNewest.current = true;
        }
        previousNewestKey.current = newestKey;
    }, [rows]);

    // What a jump reads after each await, since the rows and the window it started with go stale as pages load.
    const rowsRef = useRef(rows);
    const messagesRef = useRef(messages);
    useEffect(() => {
        rowsRef.current = rows;
        messagesRef.current = messages;
    });
    // A jump waits for frames and pages, so it can come back after the screen is gone.
    const isGone = useRef(false);
    useEffect(() => {
        isGone.current = false;

        return (): void => {
            isGone.current = true;
            if (highlightTimer.current !== null) clearTimeout(highlightTimer.current);
        };
    }, []);

    /**
     * Brings a message on screen and tints it for a moment: a search match, a reply's quote, a pinned message.
     * Older pages are loaded until the message is held, then the inverted list scrolls to its row.
     */
    const jumpTo = useCallback(async (seq: number): Promise<void> => {
        for (let page = 0; page <= MAX_JUMP_PAGES; page += 1) {
            // Two frames: one for the new page's render, one for the effect that hands its rows to this loop.
            await nextFrame();
            await nextFrame();
            if (isGone.current) return;
            const index = rowsRef.current.findIndex(
                (row) => row.type === 'message' && row.item.type === 'message' && row.item.message.seq === seq,
            );
            if (index >= 0) {
                atNewest.current = false;
                list.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true });
                setHighlightedSeq(seq);
                if (highlightTimer.current !== null) clearTimeout(highlightTimer.current);
                highlightTimer.current = setTimeout(() => {
                    setHighlightedSeq(null);
                }, HIGHLIGHT_MS);

                return;
            }
            const held = messagesRef.current;
            const oldest = held.window.messages.at(0)?.seq;
            if (!held.hasOlder || (oldest !== undefined && oldest < seq)) return;
            await held.loadOlder();
        }
    }, []);

    const isReadyToJump = data !== undefined && !messages.isLoading;
    useEffect(() => {
        if (focusSeq !== undefined && isReadyToJump) void jumpTo(focusSeq);
    }, [focusSeq, focusKey, conversationId, isReadyToJump, jumpTo]);

    if (data === undefined) {
        return (
            <View style={[styles.screen, styles.center, { backgroundColor: c.canvas }]}>
                {conversation.isError ? (
                    <ChatText style={{ color: c.inkSoft }}>{describeError(conversation.error, translate)}</ChatText>
                ) : (
                    <ActivityIndicator accessibilityLabel={t('chat.common.loading')} color={c.accent} />
                )}
            </View>
        );
    }

    const selected = isSelecting ? selectedMessages(messages.window.messages, selection.messageIds) : [];
    const selectedIds = selected.map((message) => message.id);
    const heading = conversationHeading(data, translate);
    // Only inside a call layer, and only when the server says this conversation takes calls now.
    const showsCalls = calls !== null && data.canCall && calls.activeCallId === null;
    const banner = data.isRequest ? requestBanner(data, heading.title) : null;
    const subtitle =
        heading.subtitle ??
        (heading.isSelf === true
            ? t('chat.self.subtitle')
            : data.isGroup
              ? t('chat.thread.members', { count: data.memberCount })
              : heading.lastActiveAt === null
                ? null
                : formatLastActive(heading.lastActiveAt, translate, { locale, timeZone, now }));
    const typingNames = typing
        .map((userId) => data.participants.find((participant) => participant.userId === userId)?.displayName ?? '')
        .filter((name) => name.length > 0);
    const typingLine = typingText(typingNames, translate);
    const newestSeq = messages.window.messages.at(-1)?.seq ?? 0;

    const shownPinIndex = Math.min(pinIndex, data.pinnedMessages.length - 1);
    const shownPin = data.pinnedMessages.at(shownPinIndex) ?? null;
    const pinExcerpt =
        shownPin === null ? '' : replyExcerpt({ ...shownPin, senderIsErased: false, isDeleted: false }, translate);
    // Goes to the pinned message shown and moves the bar on to the next, as on the web.
    const pressPinned = (seq: number): void => {
        void jumpTo(seq);
        setPinIndex((index) => (index + 1) % data.pinnedMessages.length);
    };

    const renderRow = ({ item: row }: { item: ChatThreadRow }): React.JSX.Element => {
        if (row.type === 'day') {
            return (
                <View style={styles.day}>
                    <ChatText
                        style={[styles.dayText, { color: c.muted, backgroundColor: c.surface, borderColor: c.line }]}
                    >
                        {formatDayLabel(row.sentAt, translate, { locale, timeZone, now })}
                    </ChatText>
                </View>
            );
        }
        if (row.type === 'new-messages') {
            return (
                <View style={styles.divider}>
                    <View style={[styles.rule, { backgroundColor: c.accentLine }]} />
                    <ChatText style={[styles.caption, { color: c.accent, fontWeight: '600' }]}>
                        {t('chat.thread.new-messages')}
                    </ChatText>
                    <View style={[styles.rule, { backgroundColor: c.accentLine }]} />
                </View>
            );
        }
        if (row.type === 'notice') {
            const message = row.item.type === 'message' ? row.item.message : null;

            const notice =
                message === null
                    ? ''
                    : systemNoticeText(message.systemKey ?? '', message.systemVariables, translate, {
                          myUserId: currentUserId,
                          time: { locale, timeZone, now },
                      });
            const quoted = message === null ? null : quotedEvent(message);
            if (quoted !== null) {
                return (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${t('chat.event.show', { title: quoted.title })}. ${notice}`}
                        onPress={() => {
                            void jumpTo(quoted.seq);
                        }}
                        style={styles.notice}
                    >
                        <ChatText style={[styles.noticeText, { color: c.inkSoft, backgroundColor: c.sunken }]}>
                            <ChatText style={{ color: c.link, fontWeight: '600' }}>{quoted.title}</ChatText>
                            {/* Its own element: a run holding an element is not cut by script. */}
                            <ChatText style={{ color: c.inkSoft }}>{`\n${notice}`}</ChatText>
                        </ChatText>
                    </Pressable>
                );
            }

            // One element with a role and the sentence as its name, so a screen reader reaches a notice the way
            // it reaches a message; inside an inverted list on the web the bare text was missing from the tree.
            return (
                <View style={styles.notice} accessible accessibilityRole="text" accessibilityLabel={notice}>
                    <ChatText style={[styles.noticeText, { color: c.inkSoft, backgroundColor: c.sunken }]}>
                        {notice}
                    </ChatText>
                </View>
            );
        }
        const senderName =
            row.showSender && row.item.type === 'message' && row.item.message.sender !== null
                ? personName(row.item.message.sender, translate)
                : null;

        const isHighlighted = row.item.type === 'message' && row.item.message.seq === highlightedSeq;
        const selectable = isSelecting && row.item.type === 'message' && isSelectable(row.item.message);
        const choice = selectable && row.item.type === 'message' ? row.item.message : null;
        const isSelected = choice !== null && selectedIds.includes(choice.id);

        return (
            <View style={styles.messageRow}>
                {/* Out of a screen reader's way while choosing: the row's own checkbox speaks for the message. */}
                <View
                    accessibilityElementsHidden={choice !== null}
                    importantForAccessibility={choice === null ? 'auto' : 'no-hide-descendants'}
                    aria-hidden={choice !== null}
                    pointerEvents={isSelecting ? 'none' : 'auto'}
                >
                    <MessageBubble
                        item={row.item}
                        conversation={data}
                        position={row.position}
                        senderName={senderName}
                        onLongPress={(message) => {
                            setSheet({ type: 'actions', message });
                        }}
                        onShowReactors={(message) => {
                            setSheet({ type: 'reactors', message });
                        }}
                        onReact={(messageId, emoji) => {
                            reaction.mutate({ messageId, emoji });
                        }}
                        onJumpTo={(seq) => {
                            void jumpTo(seq);
                        }}
                        onOpenPerson={onOpenPerson}
                        onOpenPhoto={(photo, photos) => {
                            const sentAt = itemSentAt(row.item);
                            const time = { locale, timeZone, now };
                            setSheet({
                                type: 'photo',
                                photos,
                                startIndex: Math.max(0, photos.indexOf(photo)),
                                senderName:
                                    row.item.type === 'pending' || row.item.message.isOwn
                                        ? t('chat.common.you')
                                        : row.item.message.sender === null
                                          ? ''
                                          : personName(row.item.message.sender, translate),
                                when: `${formatDayLabel(sentAt, translate, time)}, ${formatMessageTime(sentAt, time)}`,
                                caption: row.item.type === 'message' ? row.item.message.body : row.item.pending.body,
                            });
                        }}
                        onRetry={(clientMessageId) => {
                            void sender.retry(clientMessageId);
                        }}
                        onDiscard={sender.discard}
                        isHighlighted={isHighlighted || isSelected}
                    />
                </View>
                {choice !== null && (
                    <SelectTarget
                        label={`${choice.sender === null ? t('chat.common.you') : personName(choice.sender, translate)}. ${messageExcerpt(choice, translate)}`}
                        isOwn={choice.isOwn}
                        isSelected={isSelected}
                        isDisabled={!isSelected && selectedIds.length >= CHAT_SELECTED_MESSAGES}
                        onPress={() => {
                            setSelection({ conversationId, messageIds: toggleSelected(selectedIds, choice.id) });
                        }}
                    />
                )}
            </View>
        );
    };

    const sheetMessage = sheet?.type === 'actions' || sheet?.type === 'report' ? sheet.message : null;
    const permissions = sheetMessage === null ? null : messagePermissions(sheetMessage, data, now);
    const closeSheet = (): void => {
        setSheet(null);
    };
    const act = (label: string, run: () => void, tone: 'default' | 'danger' = 'default'): React.JSX.Element => (
        <Pressable
            key={label}
            accessibilityRole="button"
            onPress={() => {
                closeSheet();
                run();
            }}
            style={({ pressed }) => [styles.sheetItem, pressed && { backgroundColor: c.raised }]}
        >
            <ChatText style={{ fontSize: 16, color: tone === 'danger' ? c.critical : c.ink }}>{label}</ChatText>
        </Pressable>
    );

    return (
        <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={[styles.screen, { backgroundColor: c.canvas }]}
        >
            {showHeader && (
                <View style={[styles.header, { backgroundColor: c.surface, borderBottomColor: c.line }]}>
                    {onBack !== undefined && (
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={backLabel ?? t('chat.thread.back')}
                            onPress={onBack}
                            hitSlop={10}
                            style={styles.back}
                        >
                            <ChatText style={{ fontSize: 22, color: c.ink }}>‹</ChatText>
                        </Pressable>
                    )}
                    <Pressable
                        accessibilityRole={onOpenDetails === undefined ? undefined : 'button'}
                        // The button's name stands in place of its words, so it says whose conversation this is.
                        accessibilityLabel={[heading.title, heading.label, data.other?.statusLine?.text, subtitle]
                            .filter((part) => part !== null && part !== undefined && part !== '')
                            .join('. ')}
                        accessibilityHint={onOpenDetails === undefined ? undefined : t('chat.action.details')}
                        disabled={onOpenDetails === undefined}
                        onPress={onOpenDetails}
                        style={styles.headerText}
                    >
                        <NameWithLabel
                            name={heading.title}
                            label={heading.label}
                            nameStyle={styles.headerTitle}
                            labelStyle={[styles.label, { backgroundColor: c.raised, color: c.inkSoft }]}
                        />
                        <StatusLineText line={data.other?.statusLine} />
                        {subtitle !== null && (
                            <ChatText style={[styles.caption, { color: c.muted }]} numberOfLines={1}>
                                {subtitle}
                            </ChatText>
                        )}
                    </Pressable>
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('chat.thread.search.open')}
                        onPress={() => {
                            setSearchingIn(conversationId);
                        }}
                        hitSlop={8}
                        style={styles.searchButton}
                    >
                        <SearchGlyph color={c.ink} />
                    </Pressable>
                    {showsCalls && (
                        <View style={styles.callButtons}>
                            {[ChatCallKind.VOICE, ChatCallKind.VIDEO].map((kind) => (
                                <Pressable
                                    key={kind}
                                    accessibilityRole="button"
                                    onPress={() => {
                                        calls.startCall(data.id, kind);
                                    }}
                                    hitSlop={6}
                                    style={[styles.callButton, { borderColor: c.line }]}
                                >
                                    <ChatText style={[styles.callButtonText, { color: c.ink }]}>
                                        {t(
                                            kind === ChatCallKind.VIDEO
                                                ? 'chat.call.start-video'
                                                : 'chat.call.start-voice',
                                        )}
                                    </ChatText>
                                </Pressable>
                            ))}
                        </View>
                    )}
                </View>
            )}
            {showHeader && isSearching && (
                <ThreadSearchBar
                    conversationId={data.id}
                    onJumpTo={(seq) => {
                        void jumpTo(seq);
                    }}
                    onClose={() => {
                        setSearchingIn(null);
                    }}
                />
            )}
            <ConnectionBar withHint />
            {data.isGroup && <CallBanner conversationId={data.id} />}
            <JoinRequestBar conversation={data} onOpenDetails={onOpenDetails} />
            {shownPin !== null && (
                <View style={[styles.pinned, { backgroundColor: c.surface, borderBottomColor: c.line }]}>
                    <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                            pressPinned(shownPin.seq);
                        }}
                        style={styles.pinnedText}
                    >
                        <ChatText style={[styles.caption, { color: c.accent, fontWeight: '600' }]}>
                            {data.pinnedMessages.length > 1
                                ? t('chat.pin.bar-many', {
                                      index: shownPinIndex + 1,
                                      count: data.pinnedMessages.length,
                                  })
                                : t('chat.pin.bar')}
                        </ChatText>
                        <ChatText style={{ color: c.inkSoft, fontSize: 14 }} numberOfLines={1}>
                            {shownPin.senderName === null ? pinExcerpt : `${shownPin.senderName}: ${pinExcerpt}`}
                        </ChatText>
                    </Pressable>
                    {data.canPinMessages && (
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={t('chat.action.unpin-message')}
                            hitSlop={8}
                            style={styles.unpin}
                            onPress={() => {
                                pin.mutate({ messageId: shownPin.id, pinned: false });
                            }}
                        >
                            <ChatText style={{ fontSize: 18, color: c.muted }}>×</ChatText>
                        </Pressable>
                    )}
                </View>
            )}
            {banner !== null && (
                <View style={[styles.request, { backgroundColor: c.surface, borderBottomColor: c.line }]}>
                    <ChatText style={{ color: c.ink, fontSize: 15, fontWeight: '600' }}>
                        {t(banner.title.key, banner.title.values)}
                    </ChatText>
                    <ChatText style={{ color: c.muted, fontSize: 13, lineHeight: 18 }}>{t(banner.body.key)}</ChatText>
                </View>
            )}
            <View style={styles.listFrame}>
                <FlatList
                    ref={list}
                    inverted
                    style={styles.listFrame}
                    data={rows}
                    keyExtractor={(row) => row.key}
                    renderItem={renderRow}
                    extraData={`${highlightedSeq ?? ''}:${isSelecting ? selectedIds.join() : 'off'}`}
                    onScrollToIndexFailed={(info) => {
                        // A row far from the screen has no measured height yet: land near it, then aim again.
                        list.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false });
                        setTimeout(() => {
                            list.current?.scrollToIndex({ index: info.index, viewPosition: 0.5, animated: true });
                        }, 120);
                    }}
                    accessibilityLabel={t('chat.thread.messages')}
                    contentContainerStyle={styles.list}
                    onEndReached={() => {
                        if (messages.hasOlder && !messages.isLoadingOlder) void messages.loadOlder();
                    }}
                    onScroll={(event) => {
                        const { y } = event.nativeEvent.contentOffset;
                        atNewest.current = y < 48;
                        setIsAwayFromNewest(y > AWAY_FROM_NEWEST);
                        if (atNewest.current && !data.isRequest && newestSeq > data.myLastReadSeq) markRead(newestSeq);
                    }}
                    onContentSizeChange={() => {
                        if (!data.isRequest && newestSeq > data.myLastReadSeq) markRead(newestSeq);
                    }}
                    scrollEventThrottle={250}
                    onViewableItemsChanged={onViewableItemsChanged}
                    viewabilityConfig={IN_VIEW}
                    ListFooterComponent={
                        messages.isLoadingOlder ? (
                            <ActivityIndicator color={c.accent} style={styles.older} />
                        ) : undefined
                    }
                    ListEmptyComponent={
                        messages.isLoading ? undefined : (
                            <View style={[styles.empty, { transform: [{ scaleY: -1 }] }]}>
                                <ChatText style={{ fontSize: 18, fontWeight: '600' }}>
                                    {t(data.isSelf === true ? 'chat.self.title' : 'chat.thread.empty')}
                                </ChatText>
                                <ChatText style={{ color: c.muted }}>
                                    {t(data.isSelf === true ? 'chat.self.empty-hint' : 'chat.thread.empty-hint')}
                                </ChatText>
                            </View>
                        )
                    }
                />
                <ThreadJumps
                    mentions={mentions}
                    onJumpTo={(seq) => {
                        void jumpTo(seq);
                    }}
                    isAwayFromNewest={isAwayFromNewest}
                    onJumpToNewest={() => {
                        list.current?.scrollToOffset({ offset: 0, animated: true });
                    }}
                />
            </View>
            <ArrivingMessages
                conversationId={data.id}
                messages={messages.window.messages}
                isLoaded={!messages.isLoading}
            />
            <View accessibilityLiveRegion="polite" style={styles.typing}>
                {typingLine !== null && <ChatText style={[styles.caption, { color: c.muted }]}>{typingLine}</ChatText>}
            </View>
            {isSelecting && (
                <SelectionBar
                    conversation={data}
                    selected={selected}
                    onForward={() => {
                        setSheet({ type: 'forward', messages: selected });
                    }}
                    onDelete={() => {
                        setSheet({ type: 'delete' });
                    }}
                    onClose={closeSelection}
                />
            )}
            {/* Hidden rather than taken away, so what was being written and its attachments stay. */}
            <View style={isSelecting && styles.hidden}>
                <ScheduledBar key={`scheduled-${data.id}`} conversation={data} />
                <ChatComposer conversation={data} mode={mode} onModeChange={setMode} allowPolls={allowPolls} />
            </View>

            {sheet?.type === 'photo' && <PhotoViewer {...sheet} onClose={closeSheet} />}
            <Modal
                visible={sheet !== null && sheet.type !== 'photo'}
                transparent
                animationType="slide"
                onRequestClose={closeSheet}
            >
                <Pressable accessibilityLabel={t('chat.common.close')} style={styles.scrim} onPress={closeSheet} />
                {sheet?.type === 'remind' ? (
                    <ReminderSheet
                        messageId={sheet.message.id}
                        excerpt={messageExcerpt(sheet.message, translate)}
                        remindAt={sheet.message.remindAt}
                        onClose={closeSheet}
                    />
                ) : (
                    <View
                        style={[
                            styles.sheet,
                            {
                                // A message with every action, on a short phone, would run off the top of the screen.
                                maxHeight: Math.round(screenSize.height * 0.85),
                                backgroundColor: c.surface,
                                borderTopLeftRadius: theme.radius.panel,
                                borderTopRightRadius: theme.radius.panel,
                            },
                        ]}
                    >
                        <ScrollView style={styles.sheetScroll} bounces={false} keyboardShouldPersistTaps="handled">
                            {sheet?.type === 'actions' && permissions !== null && sheetMessage !== null && (
                                <>
                                    {((): React.JSX.Element | null => {
                                        const read = readStateOf(
                                            { type: 'message', key: sheetMessage.id, message: sheetMessage },
                                            data,
                                        );
                                        if (read?.state !== 'read-by') return null;

                                        return (
                                            <View style={styles.readers}>
                                                <ChatText
                                                    accessibilityRole="header"
                                                    style={[styles.caption, { color: c.ink, fontWeight: '600' }]}
                                                >
                                                    {t('chat.message.read-by-heading')}
                                                </ChatText>
                                                <ChatText style={[styles.caption, { color: c.inkSoft }]}>
                                                    {read.readers.join(', ')}
                                                </ChatText>
                                                {read.waiting.length > 0 && (
                                                    <>
                                                        <ChatText
                                                            accessibilityRole="header"
                                                            style={[
                                                                styles.caption,
                                                                { color: c.muted, fontWeight: '600' },
                                                            ]}
                                                        >
                                                            {t('chat.message.not-read-heading')}
                                                        </ChatText>
                                                        <ChatText style={[styles.caption, { color: c.muted }]}>
                                                            {read.waiting.join(', ')}
                                                        </ChatText>
                                                    </>
                                                )}
                                            </View>
                                        );
                                    })()}
                                    {permissions.canReact && (
                                        <View accessibilityLabel={t('chat.reaction.quick')} style={styles.quick}>
                                            {CHAT_QUICK_REACTIONS.map((emoji) => {
                                                const mine = myReaction(sheetMessage.reactions) === emoji;

                                                return (
                                                    <Pressable
                                                        key={emoji}
                                                        accessibilityRole="button"
                                                        accessibilityLabel={t('chat.reaction.react-with', { emoji })}
                                                        accessibilityState={{ selected: mine }}
                                                        onPress={() => {
                                                            closeSheet();
                                                            reaction.mutate({
                                                                messageId: sheetMessage.id,
                                                                emoji: mine ? null : emoji,
                                                            });
                                                        }}
                                                        style={[
                                                            styles.quickButton,
                                                            mine && { backgroundColor: c.accentSoft },
                                                        ]}
                                                    >
                                                        <ChatText style={{ fontSize: 24 }}>{emoji}</ChatText>
                                                    </Pressable>
                                                );
                                            })}
                                        </View>
                                    )}
                                    {permissions.canReply &&
                                        act(t('chat.action.reply'), () =>
                                            setMode({ type: 'reply', message: sheetMessage }),
                                        )}
                                    {permissions.canCopy &&
                                        capabilities.copyText !== undefined &&
                                        act(t('chat.action.copy'), () =>
                                            capabilities.copyText?.(sheetMessage.body ?? ''),
                                        )}
                                    {permissions.canForward &&
                                        act(t('chat.action.forward'), () => {
                                            // The sheet closes first, then opens again on the conversations to choose.
                                            setTimeout(() => {
                                                setSheet({ type: 'forward', messages: [sheetMessage] });
                                            }, 0);
                                        })}
                                    {allowSelection &&
                                        isSelectable(sheetMessage) &&
                                        act(t('chat.action.select'), () => {
                                            setSelection({ conversationId, messageIds: [sheetMessage.id] });
                                        })}
                                    {permissions.canEdit &&
                                        act(t('chat.action.edit'), () =>
                                            setMode({ type: 'edit', message: sheetMessage }),
                                        )}
                                    {permissions.canPin &&
                                        act(
                                            t(
                                                sheetMessage.pinnedAt === null
                                                    ? 'chat.action.pin-message'
                                                    : 'chat.action.unpin-message',
                                            ),
                                            () =>
                                                pin.mutate({
                                                    messageId: sheetMessage.id,
                                                    pinned: sheetMessage.pinnedAt === null,
                                                }),
                                        )}
                                    {allowStars &&
                                        permissions.canStar &&
                                        act(
                                            t(
                                                sheetMessage.isStarred === true
                                                    ? 'chat.action.unstar'
                                                    : 'chat.action.star',
                                            ),
                                            () =>
                                                star.mutate({
                                                    messageId: sheetMessage.id,
                                                    starred: sheetMessage.isStarred !== true,
                                                }),
                                        )}
                                    {allowReminders &&
                                        permissions.canRemind &&
                                        act(
                                            t(
                                                sheetMessage.remindAt === null || sheetMessage.remindAt === undefined
                                                    ? 'chat.action.remind'
                                                    : 'chat.action.change-reminder',
                                            ),
                                            () => {
                                                setTimeout(() => {
                                                    setSheet({ type: 'remind', message: sheetMessage });
                                                }, 0);
                                            },
                                        )}
                                    {showWhoReacted &&
                                        sheetMessage.reactions.length > 0 &&
                                        !sheetMessage.isDeleted &&
                                        act(t('chat.reaction.see-who'), () => {
                                            setTimeout(() => {
                                                setSheet({ type: 'reactors', message: sheetMessage });
                                            }, 0);
                                        })}
                                    {permissions.canReport &&
                                        act(t('chat.action.report'), () =>
                                            setSheet({ type: 'report', message: sheetMessage }),
                                        )}
                                    {permissions.canDeleteForEveryone &&
                                        act(
                                            t('chat.action.delete-for-everyone'),
                                            () => deletion.mutate({ messageId: sheetMessage.id, scope: 'everyone' }),
                                            'danger',
                                        )}
                                    {permissions.canDeleteForMe &&
                                        act(
                                            t('chat.action.delete-for-me'),
                                            () => deletion.mutate({ messageId: sheetMessage.id, scope: 'me' }),
                                            'danger',
                                        )}
                                </>
                            )}
                            {sheet?.type === 'report' && sheetMessage !== null && (
                                <>
                                    <ChatText style={styles.sheetTitle}>{t('chat.report.title-message')}</ChatText>
                                    <ChatText
                                        style={[
                                            styles.caption,
                                            { color: c.muted, paddingHorizontal: 20, paddingBottom: 8 },
                                        ]}
                                    >
                                        {t('chat.report.disclosure')}
                                    </ChatText>
                                    {Object.values(ChatReportReason).map((reason) =>
                                        act(t(`chat.report.reason.${reason}`), () =>
                                            report.mutate({
                                                target: ChatReportTarget.MESSAGE,
                                                messageId: sheetMessage.id,
                                                reason,
                                                note: null,
                                            }),
                                        ),
                                    )}
                                </>
                            )}
                        </ScrollView>
                        {sheet?.type === 'forward' && (
                            <ForwardSheet messages={sheet.messages} onSent={closeSelection} onClose={closeSheet} />
                        )}
                        {sheet?.type === 'delete' && (
                            <DeleteMessagesSheet
                                conversationId={data.id}
                                messageIds={selectedIds}
                                canDeleteForEveryone={selectionPermissions(selected, data, now).canDeleteForEveryone}
                                onDeleted={() => {
                                    closeSheet();
                                    closeSelection();
                                }}
                            />
                        )}
                        {sheet?.type === 'reactors' && <ReactorsSheet message={sheet.message} />}
                        {sheet?.type !== 'forward' && act(t('chat.common.cancel'), () => undefined)}
                    </View>
                )}
            </Modal>
        </KeyboardAvoidingView>
    );
}

/**
 * Covers a message's whole row while messages are being chosen, so a link or a photo under the finger chooses the
 * message instead. The tick sits at the row's empty side, which every message leaves.
 */
function SelectTarget({
    label,
    isOwn,
    isSelected,
    isDisabled,
    onPress,
}: Readonly<{
    label: string;
    isOwn: boolean;
    isSelected: boolean;
    isDisabled: boolean;
    onPress: () => void;
}>): React.JSX.Element {
    const { theme } = useChatNative();
    const c = theme.color;

    return (
        <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={label}
            accessibilityState={{ checked: isSelected, disabled: isDisabled }}
            // The web build reads only the `aria-` form.
            aria-checked={isSelected}
            disabled={isDisabled}
            onPress={onPress}
            style={[styles.selectTarget, { alignItems: isOwn ? 'flex-start' : 'flex-end' }]}
        >
            <View
                style={[
                    styles.tick,
                    {
                        borderColor: isSelected ? c.accent : c.lineStrong,
                        backgroundColor: isSelected ? c.accent : c.surface,
                    },
                    isDisabled && { opacity: 0.4 },
                ]}
            >
                {isSelected && <ChatText style={[styles.tickGlyph, { color: c.accentInk }]}>✓</ChatText>}
            </View>
        </Pressable>
    );
}

/** A magnifier drawn with views, since React Native's core has no SVG and a text glyph is not in every face. */
function SearchGlyph({ color }: Readonly<{ color: string }>): React.JSX.Element {
    return (
        <View style={styles.glyphBox}>
            <View style={[styles.glyphRing, { borderColor: color }]} />
            <View style={[styles.glyphHandle, { backgroundColor: color }]} />
        </View>
    );
}

const styles = StyleSheet.create({
    hidden: { display: 'none' },
    selectTarget: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, justifyContent: 'center' },
    tick: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
    tickGlyph: { fontSize: 13, lineHeight: 16, fontWeight: '700' },
    request: { paddingHorizontal: 16, paddingVertical: 12, gap: 2, borderBottomWidth: StyleSheet.hairlineWidth },
    searchButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
    glyphBox: { width: 18, height: 18 },
    glyphRing: { position: 'absolute', left: 1, top: 1, width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
    glyphHandle: {
        position: 'absolute',
        left: 11.5,
        top: 11,
        width: 2,
        height: 6,
        borderRadius: 1,
        transform: [{ rotate: '-45deg' }],
    },
    screen: { flex: 1 },
    center: { alignItems: 'center', justifyContent: 'center' },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    back: { width: 32, alignItems: 'center' },
    unpin: { minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' },
    headerText: { flex: 1 },
    callButtons: { flexDirection: 'row', gap: 6 },
    callButton: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
    callButtonText: { fontSize: 13, fontWeight: '600' },
    headerTitle: { fontSize: 18, fontWeight: '600' },
    // A product's label, drawn by `NameWithLabel`, which decides how it gives way to the name.
    label: {
        fontSize: 12,
        fontWeight: '500',
        paddingHorizontal: 8,
        paddingVertical: 1,
        borderRadius: 10,
        overflow: 'hidden',
    },
    // Bounded, so the list scrolls inside itself rather than growing the page around it.
    listFrame: { flex: 1, minHeight: 0 },
    list: { paddingHorizontal: 12, paddingVertical: 12 },
    messageRow: { paddingVertical: 3 },
    day: { alignItems: 'center', paddingVertical: 8 },
    dayText: {
        fontSize: 12,
        fontWeight: '500',
        paddingHorizontal: 12,
        paddingVertical: 2,
        borderRadius: 12,
        borderWidth: 1,
        overflow: 'hidden',
    },
    divider: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
    rule: { flex: 1, height: 1 },
    notice: { alignItems: 'center', paddingVertical: 6, paddingHorizontal: 24 },
    noticeText: {
        fontSize: 14,
        textAlign: 'center',
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 8,
        overflow: 'hidden',
    },
    caption: { fontSize: 12 },
    pinned: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    pinnedText: { flex: 1, minWidth: 0 },
    readers: { paddingHorizontal: 20, paddingBottom: 10, gap: 2 },
    typing: { minHeight: 22, paddingHorizontal: 16, justifyContent: 'center' },
    older: { paddingVertical: 12 },
    empty: { alignItems: 'center', gap: 6, paddingVertical: 64 },
    scrim: { flex: 1, backgroundColor: 'rgba(17, 23, 41, 0.4)' },
    sheet: { paddingTop: 12, paddingBottom: 28 },
    // Takes only what its actions need, and scrolls once the sheet's height is reached; Cancel stays in view below it.
    sheetScroll: { flexGrow: 0, flexShrink: 1 },
    sheetTitle: { fontSize: 18, fontWeight: '600', paddingHorizontal: 20, paddingBottom: 4 },
    sheetItem: { paddingHorizontal: 20, paddingVertical: 14 },
    quick: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 12, paddingBottom: 8 },
    quickButton: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});
