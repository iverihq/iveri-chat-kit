import type { Maybe, UUID } from '@iveri/contracts';
import type { ChatConversationSummary, ChatInboxFolder } from '@iveri/contracts/chat';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Image, Modal, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { useChatContext, useChatRealtime, useChatText, useNow } from '../provider/index.js';
import { isMuted, useConversationSettings, useInbox } from '../query/index.js';
import {
    conversationHeading,
    formatInboxTime,
    formatUnreadBadge,
    initialsOf,
    isConversationUnread,
    isOnlyMarkedUnread,
    inboxDraftText,
    scheduledCounts,
    lastMessageExcerpt,
} from '../util/index.js';

import { ChatText } from './ChatText.js';
import { NameWithLabel } from './NameWithLabel.js';
import { useChatNative } from './native-context.js';
import { StarredListScreen } from './StarredListScreen.js';

const FOLDERS: readonly ChatInboxFolder[] = ['inbox', 'requests', 'archived'];

export interface ChatInboxScreenProps {
    /** `seq` is a message to open the conversation at: one chosen from the starred list. */
    onSelectConversation: (conversationId: UUID, options?: { seq?: number }) => void;
    product?: Maybe<string>;
    showFolders?: boolean;
}

function Row({
    conversation,
    now,
    onPress,
    onLongPress,
}: Readonly<{
    conversation: ChatConversationSummary;
    now: Date;
    onPress: () => void;
    onLongPress: () => void;
}>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone, currentUserId, allowScheduledMessages, allowJoinApproval } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const heading = conversationHeading(conversation, translate);
    const isUnread = isConversationUnread(conversation);
    const isMarked = isOnlyMarkedUnread(conversation);
    const muted = isMuted(conversation.mutedUntil, now);
    const badge = formatUnreadBadge(conversation.unreadCount, locale);
    // One of mine that never went out needs something of me, so it comes before a draft and the last message.
    const failedCount = allowScheduledMessages ? scheduledCounts(conversation).failed : 0;
    const failedText = failedCount > 0 ? t('chat.schedule.bar-failed', { count: failedCount }) : null;
    const draftText = inboxDraftText(conversation);
    const waitingToJoin = allowJoinApproval ? (conversation.joinRequestCount ?? 0) : 0;
    const waitingText = waitingToJoin > 0 ? t('chat.group.join-waiting', { count: waitingToJoin }) : '';
    const excerpt = lastMessageExcerpt(conversation.lastMessage, translate, {
        // A sender's name only helps where more than two people talk: in a ride's chat it is the title already.
        isGroup: conversation.isGroup || conversation.memberCount > 2,
        isSelf: conversation.isSelf,
        myUserId: currentUserId,
    });

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={[
                heading.title,
                failedText ?? (draftText === null ? excerpt : `${t('chat.inbox.draft')} ${draftText}`),
                badge.length > 0 ? t('chat.inbox.unread', { count: conversation.unreadCount }) : '',
                isMarked ? t('chat.inbox.marked-unread') : '',
                waitingText,
            ]
                .filter((part) => part.length > 0)
                .join('. ')}
            onPress={onPress}
            onLongPress={onLongPress}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: c.raised }]}
        >
            {heading.avatar === null ? (
                <View style={[styles.avatar, { backgroundColor: c.accentSoft, borderColor: c.accentLine }]}>
                    <ChatText style={{ color: c.accent, fontWeight: '600' }}>
                        {heading.isSelf === true ? '✎' : initialsOf(heading.title)}
                    </ChatText>
                </View>
            ) : (
                <Image
                    source={{ uri: heading.avatar.thumbnailUrl }}
                    style={[styles.avatar, { borderColor: c.accentLine }]}
                />
            )}
            <View style={styles.rowBody}>
                <View style={styles.line}>
                    <NameWithLabel
                        name={heading.title}
                        label={heading.label}
                        nameStyle={[styles.title, { fontWeight: isUnread ? '600' : '500' }]}
                        labelStyle={[styles.caption, { color: c.muted }]}
                        style={styles.nameRow}
                    />
                    <ChatText style={[styles.caption, styles.time, { color: isUnread && !muted ? c.accent : c.faint }]}>
                        {conversation.lastMessage === null
                            ? ''
                            : formatInboxTime(conversation.lastMessage.sentAt, translate, { locale, timeZone, now })}
                    </ChatText>
                </View>
                {heading.subtitle !== null && (
                    <ChatText style={[styles.caption, { color: c.muted }]} numberOfLines={1}>
                        {heading.subtitle}
                    </ChatText>
                )}
                {waitingText.length > 0 && (
                    <ChatText style={[styles.caption, { color: c.accent, fontWeight: '600' }]} numberOfLines={1}>
                        {waitingText}
                    </ChatText>
                )}
                <View style={styles.line}>
                    <ChatText
                        style={[
                            styles.excerpt,
                            { color: isUnread ? c.inkSoft : c.muted, fontWeight: isUnread ? '500' : '400' },
                        ]}
                        numberOfLines={1}
                    >
                        {failedText !== null ? (
                            <ChatText style={{ color: c.critical, fontWeight: '500' }}>{failedText}</ChatText>
                        ) : draftText === null ? (
                            excerpt
                        ) : (
                            <>
                                <ChatText style={{ color: c.critical, fontWeight: '500' }}>
                                    {t('chat.inbox.draft')}
                                </ChatText>{' '}
                                {draftText}
                            </>
                        )}
                    </ChatText>
                    {conversation.isPinned && (
                        <ChatText style={[styles.caption, { color: c.faint }]}>{t('chat.inbox.pinned')}</ChatText>
                    )}
                    {isMarked && <View style={[styles.dot, { backgroundColor: muted ? c.lineStrong : c.accent }]} />}
                    {badge.length > 0 && (
                        <View style={[styles.badge, { backgroundColor: muted ? c.lineStrong : c.accent }]}>
                            <ChatText style={[styles.badgeText, { color: muted ? c.inkSoft : c.accentInk }]}>
                                {badge}
                            </ChatText>
                        </View>
                    )}
                </View>
            </View>
        </Pressable>
    );
}

/**
 * What a long press on a row offers: read or unread, pin, archive. The rest of a conversation's settings
 * are on its details screen; this is the handful worth doing without opening it.
 */
function RowSheet({
    conversation,
    onClose,
}: Readonly<{ conversation: ChatConversationSummary; onClose: () => void }>): React.JSX.Element {
    const t = useChatText();
    const { theme } = useChatNative();
    const c = theme.color;
    const { translate } = useChatContext();
    const settings = useConversationSettings(conversation.id);
    const heading = conversationHeading(conversation, translate);
    const act = (key: string, label: string, run: () => Promise<void>): React.JSX.Element => (
        <Pressable
            key={key}
            accessibilityRole="button"
            onPress={() => {
                onClose();
                void run().catch(() => undefined);
            }}
            style={({ pressed }) => [styles.sheetItem, pressed && { backgroundColor: c.raised }]}
        >
            <ChatText style={{ fontSize: 16, color: c.ink }}>{label}</ChatText>
        </Pressable>
    );

    return (
        <View
            style={[
                styles.sheet,
                {
                    backgroundColor: c.surface,
                    borderTopLeftRadius: theme.radius.panel,
                    borderTopRightRadius: theme.radius.panel,
                },
            ]}
        >
            <ChatText style={[styles.sheetTitle, { color: c.ink }]} numberOfLines={1}>
                {heading.title}
            </ChatText>
            {!conversation.isRequest &&
                (isConversationUnread(conversation)
                    ? act('mark-read', t('chat.action.mark-read'), () => settings.markRead(conversation.lastSeq))
                    : act('mark-unread', t('chat.action.mark-unread'), settings.markUnread))}
            {act('pin', t(conversation.isPinned ? 'chat.action.unpin' : 'chat.action.pin'), () =>
                settings.pin(!conversation.isPinned),
            )}
            {act('archive', t(conversation.isArchived ? 'chat.action.unarchive' : 'chat.action.archive'), () =>
                settings.archive(!conversation.isArchived),
            )}
        </View>
    );
}

/** The inbox on a phone: three folders, pull to refresh, more on reaching the end, a long press for actions. */
export function ChatInboxScreen({
    onSelectConversation,
    product,
    showFolders = true,
}: Readonly<ChatInboxScreenProps>): React.JSX.Element {
    const t = useChatText();
    const { theme } = useChatNative();
    const { allowStars } = useChatContext();
    const c = theme.color;
    const now = useNow();
    useChatRealtime();
    const [isShowingStarred, setIsShowingStarred] = useState(false);
    const showsStarred = allowStars && isShowingStarred;
    const [folder, setFolder] = useState<ChatInboxFolder>('inbox');
    const inbox = useInbox(folder, { product });
    const [actionsFor, setActionsFor] = useState<Maybe<UUID>>(null);
    // Read from the list each render, so the sheet shows the row as it is now, not as it was when pressed.
    const actionsConversation = inbox.conversations.find((conversation) => conversation.id === actionsFor);
    const closeActions = (): void => {
        setActionsFor(null);
    };

    return (
        <View style={[styles.screen, { backgroundColor: c.surface }]}>
            {allowStars && (
                <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                        setIsShowingStarred(!isShowingStarred);
                    }}
                    style={({ pressed }) => [styles.starredLink, pressed && { backgroundColor: c.raised }]}
                >
                    <ChatText style={{ fontSize: 15, fontWeight: '600', color: c.accent }}>
                        {showsStarred ? `‹ ${t('chat.starred.back')}` : `★ ${t('chat.starred.title')}`}
                    </ChatText>
                </Pressable>
            )}
            {showsStarred && (
                <StarredListScreen
                    product={product}
                    onOpen={(entry) => {
                        onSelectConversation(entry.conversationId, { seq: entry.seq });
                    }}
                />
            )}
            {!showsStarred && showFolders && (
                <View accessibilityRole="tablist" style={[styles.tabs, { backgroundColor: c.sunken }]}>
                    {FOLDERS.map((entry) => {
                        const isSelected = entry === folder;

                        return (
                            <Pressable
                                key={entry}
                                accessibilityRole="tab"
                                accessibilityState={{ selected: isSelected }}
                                onPress={() => {
                                    setFolder(entry);
                                }}
                                style={[styles.tab, isSelected && { backgroundColor: c.surface }]}
                            >
                                <ChatText
                                    style={{
                                        fontSize: 14,
                                        fontWeight: isSelected ? '600' : '500',
                                        color: isSelected ? c.ink : c.muted,
                                    }}
                                >
                                    {t(`chat.inbox.tab.${entry}`)}
                                </ChatText>
                            </Pressable>
                        );
                    })}
                </View>
            )}
            {showsStarred ? null : inbox.isLoading ? (
                <ActivityIndicator
                    accessibilityLabel={t('chat.common.loading')}
                    color={c.accent}
                    style={styles.center}
                />
            ) : (
                <FlatList
                    data={inbox.conversations}
                    keyExtractor={(conversation) => conversation.id}
                    renderItem={({ item }) => (
                        <Row
                            conversation={item}
                            now={now}
                            onPress={() => {
                                onSelectConversation(item.id);
                            }}
                            onLongPress={() => {
                                setActionsFor(item.id);
                            }}
                        />
                    )}
                    refreshControl={
                        <RefreshControl refreshing={false} onRefresh={inbox.refetch} tintColor={c.accent} />
                    }
                    onEndReached={() => {
                        if (inbox.hasMore && !inbox.isLoadingMore) inbox.loadMore();
                    }}
                    ListEmptyComponent={
                        <View style={styles.empty}>
                            <ChatText style={[styles.emptyTitle, { color: c.ink }]}>
                                {inbox.isError ? t('chat.inbox.error') : t(`chat.inbox.empty.${folder}`)}
                            </ChatText>
                            {!inbox.isError && (
                                <ChatText style={[styles.excerpt, { color: c.muted, textAlign: 'center' }]}>
                                    {t(`chat.inbox.empty.${folder}-hint`)}
                                </ChatText>
                            )}
                        </View>
                    }
                />
            )}
            <Modal
                visible={actionsConversation !== undefined}
                transparent
                animationType="slide"
                onRequestClose={closeActions}
            >
                <Pressable accessibilityLabel={t('chat.common.close')} style={styles.scrim} onPress={closeActions} />
                {actionsConversation !== undefined && (
                    <RowSheet conversation={actionsConversation} onClose={closeActions} />
                )}
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    screen: { flex: 1 },
    starredLink: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 2, alignSelf: 'flex-start' },
    tabs: { flexDirection: 'row', margin: 12, padding: 2, borderRadius: 8, gap: 2 },
    tab: { flex: 1, minHeight: 34, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
    avatar: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
    rowBody: { flex: 1, gap: 2 },
    line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    title: { flexShrink: 1, fontSize: 16 },
    // Gives way before the name, as the thread header's label does.
    nameRow: { flex: 1 },
    time: { marginLeft: 'auto' },
    caption: { fontSize: 12 },
    excerpt: { flex: 1, fontSize: 14 },
    badge: {
        minWidth: 20,
        height: 20,
        borderRadius: 10,
        paddingHorizontal: 6,
        alignItems: 'center',
        justifyContent: 'center',
    },
    badgeText: { fontSize: 11, fontWeight: '600' },
    dot: { width: 10, height: 10, borderRadius: 5 },
    scrim: { flex: 1, backgroundColor: 'rgba(17, 23, 41, 0.4)' },
    sheet: { paddingTop: 12, paddingBottom: 28 },
    sheetTitle: { fontSize: 18, fontWeight: '600', paddingHorizontal: 20, paddingBottom: 4 },
    sheetItem: { paddingHorizontal: 20, paddingVertical: 14 },
    center: { marginTop: 48 },
    empty: { alignItems: 'center', paddingHorizontal: 32, paddingVertical: 56, gap: 6 },
    emptyTitle: { fontSize: 18, fontWeight: '600' },
});
