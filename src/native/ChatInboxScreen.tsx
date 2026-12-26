import type { Maybe, UUID } from '@iveri/contracts';
import type { ChatConversationSummary, ChatInboxFolder } from '@iveri/contracts/chat';
import { useState, type ReactNode } from 'react';
import {
    ActivityIndicator,
    FlatList,
    Image,
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    RefreshControl,
    ScrollView,
    StyleSheet,
    View,
} from 'react-native';

import { useChatContext, useChatRealtime, useChatText, useNow } from '../provider/index.js';
import {
    isMuted,
    useConversationSettings,
    useFolders,
    useInbox,
    useInboxSearch,
    useReminders,
} from '../query/index.js';
import {
    activeStatusLine,
    canChooseFolders,
    conversationHeading,
    formatInboxTime,
    formatUnreadBadge,
    initialsOf,
    isConversationUnread,
    isOnlyMarkedUnread,
    isReminderDue,
    inboxDraftText,
    scheduledCounts,
    lastMessageExcerpt,
    STATUS_LINE_FALLBACK_EMOJI,
    statusLineText,
    type FolderEntry,
    type InboxLink,
    type InboxOwnList,
} from '../util/index.js';

import { ChatText } from './ChatText.js';
import { ConnectionBar } from './ConnectionBar.js';
import { EventList } from './EventList.js';
import { FolderBar } from './FolderBar.js';
import { ConversationFoldersSheet, FoldersSheet, FolderSheetModal } from './FolderSheets.js';
import { InboxLinks, InboxOwnListHeader, MoreInboxLinksSheet, type InboxLinksWaiting } from './InboxLinks.js';
import { InboxSearchField, InboxSearchResults } from './InboxSearch.js';
import { MentionedListScreen } from './MentionedListScreen.js';
import { NameWithLabel } from './NameWithLabel.js';
import { useChatNative } from './native-context.js';
import { DueRemindersBar, ReminderList } from './ReminderList.js';
import { StarredListScreen } from './StarredListScreen.js';
import { useFolderEntryLabel } from './use-folder-entry-label.js';

const FOLDERS: readonly ChatInboxFolder[] = ['inbox', 'requests', 'archived'];

export interface ChatInboxScreenProps {
    /** `seq` is a message to open the conversation at: one chosen from a list of my own. */
    onSelectConversation: (conversationId: UUID, options?: { seq?: number }) => void;
    product?: Maybe<string>;
    showFolders?: boolean;
    /** Offers to search my conversations by name and my messages by text. Off until the app asks for it. */
    showSearch?: boolean;
    /** The app's own first steps, in place of "No conversations yet"; see the web `ChatInbox`. */
    emptyInbox?: ReactNode;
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
    const { translate, locale, timeZone, currentUserId, allowScheduledMessages, allowJoinApproval, allowStatusLine } =
        useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const heading = conversationHeading(conversation, translate);
    const statusLine = allowStatusLine ? activeStatusLine(conversation.other?.statusLine, now) : null;
    const isUnread = isConversationUnread(conversation);
    const isMarked = isOnlyMarkedUnread(conversation);
    const muted = isMuted(conversation.mutedUntil, now);
    const badge = formatUnreadBadge(conversation.unreadCount, locale);
    const mentionedText =
        conversation.unreadMentionCount > 0
            ? t('chat.inbox.mentioned', { count: conversation.unreadMentionCount })
            : '';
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
        time: { locale, timeZone, now },
    });

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={[
                heading.title,
                statusLine === null ? '' : statusLineText(statusLine),
                failedText ?? (draftText === null ? excerpt : `${t('chat.inbox.draft')} ${draftText}`),
                badge.length > 0 ? t('chat.inbox.unread', { count: conversation.unreadCount }) : '',
                mentionedText,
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
                    {statusLine !== null && (
                        <ChatText style={styles.excerptEmoji}>
                            {statusLine.emoji ?? STATUS_LINE_FALLBACK_EMOJI}
                        </ChatText>
                    )}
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
                    {mentionedText.length > 0 && (
                        // In the accent even when the conversation is muted, as on the web: a mention reaches a muted person.
                        <View style={[styles.badge, { backgroundColor: c.accent }]}>
                            <ChatText style={[styles.badgeText, { color: c.accentInk }]}>@</ChatText>
                        </View>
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
 * What a long press on a row offers: read or unread, pin, my folders, archive. The rest of a conversation's settings
 * are on its details screen; this is the handful worth doing without opening it.
 */
function RowSheet({
    conversation,
    onClose,
}: Readonly<{ conversation: ChatConversationSummary; onClose: () => void }>): React.JSX.Element {
    const t = useChatText();
    const { theme } = useChatNative();
    const c = theme.color;
    const { translate, allowFolders } = useChatContext();
    const [isFiling, setIsFiling] = useState(false);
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

    // In the same modal rather than a second one: iOS opens none while another is still closing.
    if (isFiling) return <ConversationFoldersSheet conversation={conversation} onClose={onClose} />;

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
            {allowFolders && canChooseFolders(conversation) && (
                <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                        setIsFiling(true);
                    }}
                    style={({ pressed }) => [styles.sheetItem, pressed && { backgroundColor: c.raised }]}
                >
                    <ChatText style={{ fontSize: 16, color: c.ink }}>{t('chat.folders.file')}</ChatText>
                </Pressable>
            )}
            {act('archive', t(conversation.isArchived ? 'chat.action.unarchive' : 'chat.action.archive'), () =>
                settings.archive(!conversation.isArchived),
            )}
        </View>
    );
}

/** The folders that did not fit in the row, to open one of them. */
function MoreFoldersSheet({
    entries,
    onSelect,
}: Readonly<{ entries: FolderEntry[]; onSelect: (folderId: UUID | null) => void }>): React.JSX.Element {
    const t = useChatText();
    const { theme } = useChatNative();
    const c = theme.color;
    const { locale } = useChatContext();
    const labelOf = useFolderEntryLabel();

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
            <ChatText style={[styles.sheetTitle, { color: c.ink }]}>{t('chat.folders.more-label')}</ChatText>
            {entries.map((entry) => (
                <Pressable
                    key={entry.id ?? 'all'}
                    accessibilityRole="button"
                    accessibilityLabel={labelOf(entry)}
                    onPress={() => {
                        onSelect(entry.id);
                    }}
                    style={({ pressed }) => [styles.sheetItem, styles.line, pressed && { backgroundColor: c.raised }]}
                >
                    <ChatText style={{ flex: 1, fontSize: 16, color: c.ink }}>{entry.name}</ChatText>
                    <ChatText style={{ fontSize: 14, fontWeight: '600', color: c.accent }}>
                        {entry.unreadCount > 0
                            ? formatUnreadBadge(entry.unreadCount, locale)
                            : entry.hasMarkedUnread
                              ? '●'
                              : ''}
                    </ChatText>
                </Pressable>
            ))}
        </View>
    );
}

/** The inbox on a phone: three folders, with `allowFolders` my own over the first, pull to refresh, more on reaching the end, a long press for actions. */
export function ChatInboxScreen({
    onSelectConversation,
    product,
    showFolders = true,
    showSearch = false,
    emptyInbox,
}: Readonly<ChatInboxScreenProps>): React.JSX.Element {
    const t = useChatText();
    const { theme } = useChatNative();
    const { allowStars, allowMentions, allowFolders, allowEvents, allowReminders } = useChatContext();
    const c = theme.color;
    const now = useNow();
    useChatRealtime();
    // Lists of my own that stand in place of the inbox.
    const [wantedList, setWantedList] = useState<InboxOwnList | null>(null);
    const showsStarred = allowStars && wantedList === 'starred';
    const showsMentions = allowMentions && wantedList === 'mentions';
    // Events are only in Baasi's own groups, so a screen narrowed to one product has none.
    const hasEvents = allowEvents && (product === null || product === undefined);
    const showsEvents = hasEvents && wantedList === 'events';
    const hasReminders = allowReminders && (product === null || product === undefined);
    const showsReminders = hasReminders && wantedList === 'reminders';
    const showsOwnList = showsStarred || showsMentions || showsEvents || showsReminders;
    const ownList = showsOwnList ? wantedList : null;
    const [folder, setFolder] = useState<ChatInboxFolder>('inbox');
    // Folders are kept over the whole of my inbox, so a screen narrowed to one product has none.
    const hasFolders = allowFolders && showFolders && (product === null || product === undefined);
    const folders = useFolders({ enabled: hasFolders });
    const links: InboxLink[] = [
        ...(allowMentions ? (['mentions'] as const) : []),
        ...(allowStars ? (['starred'] as const) : []),
        ...(hasEvents ? (['events'] as const) : []),
        ...(hasReminders ? (['reminders'] as const) : []),
        ...(hasFolders ? (['folders'] as const) : []),
    ];
    const reminders = useReminders({ enabled: hasReminders });
    const dueCount = (reminders.data?.reminders ?? []).filter((entry) => isReminderDue(entry, now)).length;
    const waiting: InboxLinksWaiting =
        hasReminders && dueCount > 0
            ? { reminders: { count: dueCount, label: t('chat.reminder.due', { count: dueCount }) } }
            : {};
    const [showsMoreLinks, setShowsMoreLinks] = useState(false);
    const openLink = (link: InboxLink): void => {
        setShowsMoreLinks(false);
        if (link === 'folders') setArranging('all');
        else setWantedList(link);
    };
    const [wantedFolderId, setWantedFolderId] = useState<UUID | null>(null);
    const [arranging, setArranging] = useState<'all' | 'choose' | null>(null);
    const [moreFolders, setMoreFolders] = useState<FolderEntry[] | null>(null);
    const myFolders = folders.data?.folders ?? [];
    // One deleted here or on another device shows the whole inbox.
    const openFolder =
        hasFolders && folder === 'inbox' ? myFolders.find((entry) => entry.id === wantedFolderId) : undefined;
    const [search, setSearch] = useState('');
    // A search is over all of them, so the folder it was started from does not hide what it finds.
    const wantedInFolder = search.trim().length > 0 ? undefined : openFolder?.id;
    const inbox = useInbox(folder, { product, folderId: wantedInFolder });
    const found = useInboxSearch(showSearch ? search : '', {
        folder,
        loaded: inbox.conversations,
        isComplete: !inbox.isLoading && !inbox.hasMore,
        product,
    });
    const { isSearching } = found;
    // On the first day there is nothing to search, and the app's first steps have the screen.
    const offersSearch =
        showSearch && (isSearching || emptyInbox === undefined || folder !== 'inbox' || inbox.conversations.length > 0);
    const [actionsFor, setActionsFor] = useState<Maybe<UUID>>(null);
    // Read from the list each render, so the sheet shows the row as it is now, not as it was when pressed.
    const actionsConversation = found.conversations.find((conversation) => conversation.id === actionsFor);
    const renderRow = (conversation: ChatConversationSummary): React.JSX.Element => (
        <Row
            key={conversation.id}
            conversation={conversation}
            now={now}
            onPress={() => {
                onSelectConversation(conversation.id);
            }}
            onLongPress={() => {
                setActionsFor(conversation.id);
            }}
        />
    );
    const closeActions = (): void => {
        setActionsFor(null);
    };
    const closeArranging = (): void => {
        setShowsMoreLinks(false);
        setArranging(null);
    };
    const closeMore = (): void => {
        setMoreFolders(null);
    };

    return (
        <View style={[styles.screen, { backgroundColor: c.surface }]}>
            {ownList !== null && (
                <InboxOwnListHeader
                    list={ownList}
                    onBack={() => {
                        setWantedList(null);
                    }}
                />
            )}
            <ConnectionBar />
            {offersSearch && ownList === null && <InboxSearchField value={search} onChange={setSearch} />}
            {ownList === null && !isSearching && links.length > 0 && (
                <InboxLinks
                    links={links}
                    waiting={waiting}
                    onOpen={openLink}
                    onMore={() => {
                        setShowsMoreLinks(true);
                    }}
                />
            )}
            {showsStarred && (
                <StarredListScreen
                    product={product}
                    onOpen={(entry) => {
                        onSelectConversation(entry.conversationId, { seq: entry.seq });
                    }}
                />
            )}
            {showsMentions && (
                <MentionedListScreen
                    product={product}
                    onOpen={(entry) => {
                        onSelectConversation(entry.conversationId, { seq: entry.seq });
                    }}
                />
            )}
            {showsEvents && (
                <ScrollView>
                    <EventList
                        onOpen={(entry) => {
                            onSelectConversation(entry.conversationId, { seq: entry.seq });
                        }}
                    />
                </ScrollView>
            )}
            {showsReminders && (
                <ReminderList
                    onOpen={(entry) => {
                        onSelectConversation(entry.conversationId, { seq: entry.seq });
                    }}
                />
            )}
            {hasReminders && !isSearching && !showsOwnList && (
                <DueRemindersBar
                    onOpen={() => {
                        setWantedList('reminders');
                    }}
                />
            )}
            {!showsOwnList && showFolders && (
                <View accessibilityRole="tablist" style={[styles.tabs, { backgroundColor: c.sunken }]}>
                    {FOLDERS.map((entry) => {
                        const isSelected = entry === folder;

                        return (
                            <Pressable
                                key={entry}
                                accessibilityRole="tab"
                                accessibilityState={{ selected: isSelected }}
                                aria-selected={isSelected}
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
            {!showsOwnList &&
                !isSearching &&
                hasFolders &&
                folder === 'inbox' &&
                folders.data !== undefined &&
                myFolders.length > 0 && (
                    <FolderBar
                        folders={folders.data}
                        selectedId={openFolder?.id}
                        onSelect={setWantedFolderId}
                        onMore={setMoreFolders}
                    />
                )}
            {showsOwnList ? null : isSearching ? (
                <InboxSearchResults
                    found={found}
                    renderConversation={renderRow}
                    onOpenMessage={(conversationId, seq) => {
                        onSelectConversation(conversationId, { seq });
                    }}
                />
            ) : inbox.isLoading ? (
                <ActivityIndicator
                    accessibilityLabel={t('chat.common.loading')}
                    color={c.accent}
                    style={styles.center}
                />
            ) : (
                <FlatList
                    data={inbox.conversations}
                    keyExtractor={(conversation) => conversation.id}
                    renderItem={({ item }) => renderRow(item)}
                    refreshControl={
                        <RefreshControl refreshing={false} onRefresh={inbox.refetch} tintColor={c.accent} />
                    }
                    onEndReached={() => {
                        if (inbox.hasMore && !inbox.isLoadingMore) inbox.loadMore();
                    }}
                    ListEmptyComponent={
                        folder === 'inbox' && openFolder === undefined && !inbox.isError && emptyInbox !== undefined ? (
                            <>{emptyInbox}</>
                        ) : (
                            <View style={styles.empty}>
                                <ChatText style={[styles.emptyTitle, { color: c.ink }]}>
                                    {inbox.isError
                                        ? t('chat.inbox.error')
                                        : openFolder === undefined
                                          ? t(`chat.inbox.empty.${folder}`)
                                          : t('chat.folders.nothing-in')}
                                </ChatText>
                                {!inbox.isError && (
                                    <ChatText style={[styles.excerpt, { color: c.muted, textAlign: 'center' }]}>
                                        {openFolder === undefined
                                            ? t(`chat.inbox.empty.${folder}-hint`)
                                            : t('chat.folders.nothing-in-hint')}
                                    </ChatText>
                                )}
                                {!inbox.isError && openFolder !== undefined && (
                                    <Pressable
                                        accessibilityRole="button"
                                        onPress={() => {
                                            setArranging('choose');
                                        }}
                                        style={styles.emptyLink}
                                    >
                                        <ChatText style={{ fontSize: 15, fontWeight: '600', color: c.accent }}>
                                            {t('chat.folders.choose')}
                                        </ChatText>
                                    </Pressable>
                                )}
                            </View>
                        )
                    }
                />
            )}
            <Modal
                visible={actionsConversation !== undefined}
                transparent
                animationType="slide"
                onRequestClose={closeActions}
            >
                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.screen}>
                    <Pressable
                        accessibilityLabel={t('chat.common.close')}
                        style={styles.scrim}
                        onPress={closeActions}
                    />
                    {actionsConversation !== undefined && (
                        <RowSheet conversation={actionsConversation} onClose={closeActions} />
                    )}
                </KeyboardAvoidingView>
            </Modal>
            {/* One modal for both, since "More" leads to the folders: iOS opens none while another is still closing. */}
            {(showsMoreLinks || arranging !== null) && (
                <FolderSheetModal onClose={closeArranging}>
                    {arranging === null ? (
                        <MoreInboxLinksSheet links={links} waiting={waiting} onOpen={openLink} />
                    ) : (
                        <FoldersSheet
                            chooseFor={arranging === 'choose' ? openFolder : undefined}
                            onMade={(made) => {
                                setFolder('inbox');
                                setWantedFolderId(made.id);
                            }}
                            onClose={closeArranging}
                        />
                    )}
                </FolderSheetModal>
            )}
            {moreFolders !== null && (
                <FolderSheetModal onClose={closeMore}>
                    <MoreFoldersSheet
                        entries={moreFolders}
                        onSelect={(folderId) => {
                            setWantedFolderId(folderId);
                            closeMore();
                        }}
                    />
                </FolderSheetModal>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    screen: { flex: 1 },
    emptyLink: { paddingVertical: 10 },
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
    excerptEmoji: { fontSize: 14 },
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
