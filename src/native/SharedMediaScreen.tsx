import type { UUID } from '@iveri/contracts';
import { ChatAttachmentKind } from '@iveri/contracts/chat';
import type { ChatSharedMediaItem } from '@iveri/contracts/chat';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, StyleSheet, View } from 'react-native';

import type { ChatKitMessageKey } from '../i18n/index.js';
import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useSharedMedia } from '../query/index.js';
import { formatByteSize, formatInboxTime, sharedMediaSender } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { VoiceNote } from './MessageBubble.js';
import { useChatNative } from './native-context.js';

const PHOTO_COLUMNS = 3;

const TABS: readonly { kind: ChatAttachmentKind; labelKey: ChatKitMessageKey; emptyKey: ChatKitMessageKey }[] = [
    { kind: ChatAttachmentKind.PHOTO, labelKey: 'chat.media.tab.photo', emptyKey: 'chat.media.empty.photo' },
    { kind: ChatAttachmentKind.VOICE, labelKey: 'chat.media.tab.voice', emptyKey: 'chat.media.empty.voice' },
    { kind: ChatAttachmentKind.FILE, labelKey: 'chat.media.tab.file', emptyKey: 'chat.media.empty.file' },
];

export interface SharedMediaScreenProps {
    conversationId: UUID;
    onBack: () => void;
    onOpenMessage: (seq: number) => void;
}

function MediaItem({
    item,
    onOpenMessage,
}: Readonly<{ item: ChatSharedMediaItem; onOpenMessage: (seq: number) => void }>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone } = useChatContext();
    const { theme, capabilities } = useChatNative();
    const c = theme.color;
    const now = useNow();
    const { attachment } = item;
    const name = sharedMediaSender(item, translate);
    const when = formatInboxTime(item.sentAt, translate, { locale, timeZone, now });
    const open = (): void => {
        onOpenMessage(item.seq);
    };

    if (attachment.kind === ChatAttachmentKind.PHOTO) {
        return (
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('chat.media.photo-label', { name, when })}
                onPress={open}
                style={[styles.tile, { backgroundColor: c.raised }]}
            >
                <Image source={{ uri: attachment.thumbnailUrl ?? attachment.url }} style={styles.photo} />
            </Pressable>
        );
    }

    return (
        <View style={[styles.row, { borderBottomColor: c.line }]}>
            {attachment.kind === ChatAttachmentKind.VOICE ? (
                <VoiceNote attachment={attachment} isOwn={item.isOwn} />
            ) : (
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('chat.message.download', { name: attachment.fileName })}
                    disabled={capabilities.openUrl === undefined}
                    onPress={() => {
                        capabilities.openUrl?.(attachment.url);
                    }}
                    style={styles.file}
                >
                    <ChatText numberOfLines={2} style={{ color: c.ink, fontSize: 16, fontWeight: '500' }}>
                        {attachment.fileName}
                    </ChatText>
                    <ChatText style={[styles.caption, { color: c.muted }]}>
                        {formatByteSize(attachment.sizeBytes, locale)}
                    </ChatText>
                </Pressable>
            )}
            <View style={styles.foot}>
                <ChatText style={[styles.caption, styles.who, { color: c.muted }]}>{`${name} · ${when}`}</ChatText>
                <Pressable accessibilityRole="button" onPress={open} hitSlop={8}>
                    <ChatText style={[styles.caption, { color: c.accent, fontWeight: '600' }]}>
                        {t('chat.media.show-in-chat')}
                    </ChatText>
                </Pressable>
            </View>
        </View>
    );
}

/**
 * What was shared in a conversation, on a phone, in place of its details: the web panel's rules, a grid of photographs
 * and lists of voice notes and files, each opening the conversation at the message it came in.
 */
export function SharedMediaScreen({
    conversationId,
    onBack,
    onOpenMessage,
}: Readonly<SharedMediaScreenProps>): React.JSX.Element {
    const t = useChatText();
    const { theme } = useChatNative();
    const c = theme.color;
    const [kind, setKind] = useState<ChatAttachmentKind>(ChatAttachmentKind.PHOTO);
    const tab = TABS.find((candidate) => candidate.kind === kind) ?? TABS[0];
    const media = useSharedMedia(conversationId, kind);
    const isGrid = kind === ChatAttachmentKind.PHOTO;

    return (
        <View style={[styles.screen, { backgroundColor: c.surface }]}>
            <View style={[styles.header, { borderBottomColor: c.line }]}>
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('chat.media.back')}
                    onPress={onBack}
                    hitSlop={10}
                    style={styles.back}
                >
                    <ChatText style={{ fontSize: 22, color: c.ink }}>‹</ChatText>
                </Pressable>
                <ChatText style={[styles.title, { color: c.ink }]}>{t('chat.media.title')}</ChatText>
            </View>
            <View accessibilityRole="tablist" style={[styles.tabs, { borderBottomColor: c.line }]}>
                {TABS.map((candidate) => {
                    const isSelected = candidate.kind === kind;

                    return (
                        <Pressable
                            key={candidate.kind}
                            accessibilityRole="tab"
                            accessibilityState={{ selected: isSelected }}
                            aria-selected={isSelected}
                            onPress={() => {
                                setKind(candidate.kind);
                            }}
                            style={[styles.tab, { borderBottomColor: isSelected ? c.accent : 'transparent' }]}
                        >
                            <ChatText
                                style={{
                                    fontSize: 14,
                                    textAlign: 'center',
                                    color: isSelected ? c.accent : c.muted,
                                    fontWeight: isSelected ? '600' : '400',
                                }}
                            >
                                {t(candidate.labelKey)}
                            </ChatText>
                        </Pressable>
                    );
                })}
            </View>
            {media.isLoading ? (
                <ActivityIndicator
                    accessibilityLabel={t('chat.common.loading')}
                    color={c.accent}
                    style={styles.loading}
                />
            ) : (
                <FlatList
                    // React Native refuses to change the number of columns of a list it has already drawn.
                    key={kind}
                    data={media.items}
                    numColumns={isGrid ? PHOTO_COLUMNS : 1}
                    keyExtractor={(item) => item.attachment.id}
                    renderItem={({ item }) => <MediaItem item={item} onOpenMessage={onOpenMessage} />}
                    contentContainerStyle={isGrid ? styles.grid : styles.list}
                    onEndReached={() => {
                        if (media.hasMore && !media.isLoadingMore) media.loadMore();
                    }}
                    ListEmptyComponent={
                        <View style={styles.empty}>
                            <ChatText
                                accessibilityRole={media.isError ? 'alert' : undefined}
                                style={{ color: c.muted, fontSize: 15, textAlign: 'center' }}
                            >
                                {t(media.isError ? 'chat.media.failed' : tab.emptyKey)}
                            </ChatText>
                            {media.isError && (
                                <Pressable accessibilityRole="button" onPress={media.refetch} hitSlop={8}>
                                    <ChatText style={{ color: c.accent, fontSize: 15, fontWeight: '600' }}>
                                        {t('chat.common.retry')}
                                    </ChatText>
                                </Pressable>
                            )}
                        </View>
                    }
                />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    screen: { flex: 1 },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 12,
        paddingVertical: 12,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    back: { width: 32, alignItems: 'center' },
    title: { flex: 1, fontSize: 18, fontWeight: '600' },
    tabs: { flexDirection: 'row', paddingHorizontal: 8, borderBottomWidth: StyleSheet.hairlineWidth },
    tab: { flex: 1, minHeight: 44, justifyContent: 'center', paddingHorizontal: 4, borderBottomWidth: 2 },
    loading: { marginTop: 48 },
    grid: { padding: 2 },
    tile: { width: `${100 / PHOTO_COLUMNS}%`, aspectRatio: 1, borderWidth: 1, borderColor: 'transparent' },
    photo: { flex: 1 },
    list: { paddingHorizontal: 16 },
    row: { paddingVertical: 12, gap: 8, borderBottomWidth: StyleSheet.hairlineWidth },
    file: { gap: 2 },
    foot: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
    who: { flexShrink: 1 },
    caption: { fontSize: 13 },
    empty: { alignItems: 'center', paddingHorizontal: 32, paddingVertical: 56, gap: 12 },
});
