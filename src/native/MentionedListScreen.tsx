import type { Maybe } from '@iveri/contracts';
import type { ChatMentionedMessage } from '@iveri/contracts/chat';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useMentionedMessages } from '../query/index.js';
import { formatInboxTime, starredExcerpt, starredHeading } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { NameWithLabel } from './NameWithLabel.js';
import { useChatNative } from './native-context.js';

function MentionedRow({
    entry,
    onOpen,
}: Readonly<{ entry: ChatMentionedMessage; onOpen: (entry: ChatMentionedMessage) => void }>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone } = useChatContext();
    const c = useChatNative().theme.color;
    const now = useNow();
    const heading = starredHeading(entry, translate);
    const line = starredExcerpt(entry, translate);
    const spoken = [heading.title, ...(entry.isUnread ? [t('chat.mentions.unread')] : []), line].join('. ');

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={spoken}
            onPress={() => {
                onOpen(entry);
            }}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: c.raised }]}
        >
            <View style={styles.line}>
                <NameWithLabel
                    name={heading.title}
                    label={heading.label}
                    nameStyle={[styles.title, { color: c.ink }]}
                    labelStyle={[styles.caption, { color: c.muted }]}
                    style={styles.nameRow}
                />
                <ChatText
                    style={[
                        styles.caption,
                        styles.time,
                        { color: entry.isUnread ? c.accent : c.faint, fontWeight: entry.isUnread ? '600' : '400' },
                    ]}
                >
                    {formatInboxTime(entry.sentAt, translate, { locale, timeZone, now })}
                </ChatText>
            </View>
            {heading.subtitle !== null && (
                <ChatText numberOfLines={1} style={[styles.caption, { color: c.muted }]}>
                    {heading.subtitle}
                </ChatText>
            )}
            <View style={styles.words}>
                <ChatText
                    numberOfLines={2}
                    style={[styles.excerpt, styles.grows, { color: entry.isUnread ? c.inkSoft : c.muted }]}
                >
                    {line}
                </ChatText>
                {entry.isUnread && <View style={[styles.dot, { backgroundColor: c.accent }]} />}
            </View>
        </Pressable>
    );
}

/**
 * The messages that name me, on a phone, newest first and those I have not read yet marked, from the product the inbox
 * shows (every conversation when it names none). Pressing one opens its conversation at it.
 */
export function MentionedListScreen({
    onOpen,
    product,
}: Readonly<{ onOpen: (entry: ChatMentionedMessage) => void; product?: Maybe<string> }>): React.JSX.Element {
    const t = useChatText();
    const c = useChatNative().theme.color;
    const mentioned = useMentionedMessages({ product });

    if (mentioned.isLoading) {
        return (
            <ActivityIndicator accessibilityLabel={t('chat.common.loading')} color={c.accent} style={styles.center} />
        );
    }

    return (
        <FlatList
            data={mentioned.messages}
            keyExtractor={(entry) => entry.messageId}
            renderItem={({ item }) => <MentionedRow entry={item} onOpen={onOpen} />}
            onEndReached={() => {
                if (mentioned.hasMore && !mentioned.isLoadingMore) mentioned.loadMore();
            }}
            ListEmptyComponent={
                <View style={styles.empty}>
                    <ChatText style={[styles.emptyTitle, { color: c.ink }]}>
                        {mentioned.isError ? t('chat.mentions.failed') : t('chat.mentions.empty')}
                    </ChatText>
                    {mentioned.isError ? (
                        <Pressable
                            accessibilityRole="button"
                            onPress={mentioned.refetch}
                            style={({ pressed }) => [styles.retry, pressed && { backgroundColor: c.raised }]}
                        >
                            <ChatText style={{ fontSize: 15, fontWeight: '600', color: c.accent }}>
                                {t('chat.common.retry')}
                            </ChatText>
                        </Pressable>
                    ) : (
                        <ChatText style={[styles.excerpt, { color: c.muted, textAlign: 'center' }]}>
                            {t('chat.mentions.empty-hint')}
                        </ChatText>
                    )}
                </View>
            }
        />
    );
}

const styles = StyleSheet.create({
    row: { paddingHorizontal: 16, paddingVertical: 10, gap: 2 },
    line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    title: { flexShrink: 1, fontSize: 16, fontWeight: '600' },
    caption: { fontSize: 12 },
    time: { marginLeft: 'auto' },
    // Gives way before the name, as the inbox row's label does.
    nameRow: { flex: 1 },
    words: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
    grows: { flex: 1 },
    excerpt: { fontSize: 14 },
    dot: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
    retry: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 10 },
    center: { marginTop: 48 },
    empty: { alignItems: 'center', paddingHorizontal: 32, paddingVertical: 56, gap: 6 },
    emptyTitle: { fontSize: 18, fontWeight: '600', textAlign: 'center' },
});
