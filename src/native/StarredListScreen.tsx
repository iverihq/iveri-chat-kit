import type { ChatStarredMessage } from '@iveri/contracts/chat';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useStarMessage, useStarredMessages } from '../query/index.js';
import { formatInboxTime, productText, starredExcerpt } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

function StarredRow({
    entry,
    onOpen,
}: Readonly<{ entry: ChatStarredMessage; onOpen: (entry: ChatStarredMessage) => void }>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const now = useNow();
    const unstar = useStarMessage(entry.conversationId);
    const title = productText(entry.conversationTitle, translate);
    const line = starredExcerpt(entry, translate);

    return (
        <View style={styles.row}>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${title}. ${line}`}
                onPress={() => {
                    onOpen(entry);
                }}
                style={({ pressed }) => [styles.body, pressed && { backgroundColor: c.raised }]}
            >
                <View style={styles.line}>
                    <ChatText numberOfLines={1} style={[styles.title, { color: c.ink }]}>
                        {title}
                    </ChatText>
                    <ChatText style={[styles.caption, { color: c.faint }]}>
                        {formatInboxTime(entry.sentAt, translate, { locale, timeZone, now })}
                    </ChatText>
                </View>
                <ChatText numberOfLines={2} style={[styles.excerpt, { color: c.muted }]}>
                    {line}
                </ChatText>
                {unstar.isError && (
                    <ChatText accessibilityRole="alert" style={[styles.caption, { color: c.critical }]}>
                        {t('chat.starred.unstar-failed')}
                    </ChatText>
                )}
            </Pressable>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('chat.action.unstar')}
                disabled={unstar.isPending}
                hitSlop={8}
                onPress={() => {
                    unstar.mutate({ messageId: entry.messageId, starred: false });
                }}
                style={styles.star}
            >
                <ChatText style={{ fontSize: 20, color: c.accent }}>★</ChatText>
            </Pressable>
        </View>
    );
}

/** The messages I starred, on a phone: pressing one opens its conversation at it, the star takes it off. */
export function StarredListScreen({
    onOpen,
}: Readonly<{ onOpen: (entry: ChatStarredMessage) => void }>): React.JSX.Element {
    const t = useChatText();
    const { theme } = useChatNative();
    const c = theme.color;
    const starred = useStarredMessages();

    if (starred.isLoading) {
        return (
            <ActivityIndicator accessibilityLabel={t('chat.common.loading')} color={c.accent} style={styles.center} />
        );
    }

    return (
        <FlatList
            data={starred.messages}
            keyExtractor={(entry) => entry.messageId}
            renderItem={({ item }) => <StarredRow entry={item} onOpen={onOpen} />}
            onEndReached={() => {
                if (starred.hasMore && !starred.isLoadingMore) starred.loadMore();
            }}
            ListEmptyComponent={
                <View style={styles.empty}>
                    <ChatText style={[styles.emptyTitle, { color: c.ink }]}>
                        {starred.isError ? t('chat.starred.failed') : t('chat.starred.empty')}
                    </ChatText>
                    {!starred.isError && (
                        <ChatText style={[styles.excerpt, { color: c.muted, textAlign: 'center' }]}>
                            {t('chat.starred.empty-hint')}
                        </ChatText>
                    )}
                </View>
            }
        />
    );
}

const styles = StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'flex-start' },
    body: { flex: 1, paddingHorizontal: 16, paddingVertical: 10, gap: 2 },
    line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    title: { flexShrink: 1, fontSize: 16, fontWeight: '600' },
    caption: { fontSize: 12, marginLeft: 'auto' },
    excerpt: { fontSize: 14 },
    star: { paddingHorizontal: 14, paddingVertical: 12 },
    center: { marginTop: 48 },
    empty: { alignItems: 'center', paddingHorizontal: 32, paddingVertical: 56, gap: 6 },
    emptyTitle: { fontSize: 18, fontWeight: '600' },
});
