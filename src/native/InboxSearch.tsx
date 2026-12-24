import type { UUID } from '@iveri/contracts';
import type { ChatConversationSummary, ChatMessageSearchHit } from '@iveri/contracts/chat';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import type { ChatInboxSearch } from '../query/index.js';
import { formatInboxTime, productText } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

/** The field over the inbox. Its cross takes the words away and brings the conversations back. */
export function InboxSearchField({
    value,
    onChange,
}: Readonly<{ value: string; onChange: (value: string) => void }>): React.JSX.Element {
    const t = useChatText();
    const { theme } = useChatNative();
    const c = theme.color;

    return (
        <View style={[styles.field, { backgroundColor: c.sunken, borderRadius: theme.radius.control }]}>
            <View style={styles.glass} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <View style={[styles.lens, { borderColor: c.muted }]} />
                <View style={[styles.handle, { backgroundColor: c.muted }]} />
            </View>
            <TextInput
                value={value}
                accessibilityLabel={t('chat.inbox.search.label')}
                placeholder={t('chat.inbox.search.placeholder')}
                placeholderTextColor={c.muted}
                returnKeyType="search"
                autoCorrect={false}
                autoCapitalize="none"
                onChangeText={onChange}
                style={[styles.input, { color: c.ink }]}
            />
            {value.length > 0 && (
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('chat.inbox.search.clear')}
                    hitSlop={6}
                    onPress={() => {
                        onChange('');
                    }}
                    style={styles.clear}
                >
                    <ChatText style={{ color: c.muted, fontSize: 15 }}>✕</ChatText>
                </Pressable>
            )}
        </View>
    );
}

function Hit({
    hit,
    now,
    onPress,
}: Readonly<{ hit: ChatMessageSearchHit; now: Date; onPress: () => void }>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone } = useChatContext();
    const c = useChatNative().theme.color;

    return (
        <Pressable
            accessibilityRole="button"
            onPress={onPress}
            style={({ pressed }) => [styles.hit, pressed && { backgroundColor: c.raised }]}
        >
            <View style={styles.line}>
                <ChatText numberOfLines={1} style={[styles.title, { color: c.ink }]}>
                    {hit.isSelf === true ? t('chat.self.title') : productText(hit.conversationTitle, translate)}
                </ChatText>
                <ChatText style={[styles.caption, { color: c.muted }]}>
                    {formatInboxTime(hit.sentAt, translate, { locale, timeZone, now })}
                </ChatText>
            </View>
            <ChatText numberOfLines={2} style={[styles.excerpt, { color: c.inkSoft }]}>
                {hit.senderName === null
                    ? hit.excerpt
                    : t('chat.preview.sender', { name: hit.senderName, text: hit.excerpt })}
            </ChatText>
        </Pressable>
    );
}

/** What a search of the inbox found: conversations by name, then messages by text, each opening where it is. */
export function InboxSearchResults({
    found,
    renderConversation,
    onOpenMessage,
}: Readonly<{
    found: ChatInboxSearch;
    renderConversation: (conversation: ChatConversationSummary) => React.JSX.Element;
    onOpenMessage: (conversationId: UUID, seq: number) => void;
}>): React.JSX.Element {
    const t = useChatText();
    const c = useChatNative().theme.color;
    const now = useNow();
    const heading = (text: string): React.JSX.Element => (
        <ChatText accessibilityRole="header" style={[styles.heading, { color: c.muted }]}>
            {text}
        </ChatText>
    );

    return (
        <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={styles.list}
        >
            {found.conversations.length > 0 && (
                <View>
                    {heading(t('chat.inbox.search.conversations'))}
                    {found.conversations.map(renderConversation)}
                </View>
            )}
            {found.messages.length > 0 && (
                <View>
                    {heading(t('chat.inbox.search.messages'))}
                    {found.messages.map((hit) => (
                        <Hit
                            key={hit.messageId}
                            hit={hit}
                            now={now}
                            onPress={() => {
                                onOpenMessage(hit.conversationId, hit.seq);
                            }}
                        />
                    ))}
                </View>
            )}
            {(found.hasNothing || found.isError) && (
                <ChatText accessibilityLiveRegion="polite" style={[styles.nothing, { color: c.muted }]}>
                    {found.isError
                        ? t('chat.thread.search.error')
                        : t('chat.inbox.search.empty', { query: found.query })}
                </ChatText>
            )}
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    field: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        marginHorizontal: 12,
        marginTop: 8,
        paddingLeft: 12,
        minHeight: 44,
    },
    glass: { width: 16, height: 16 },
    lens: { width: 12, height: 12, borderRadius: 6, borderWidth: 1.6 },
    handle: {
        position: 'absolute',
        right: 0,
        bottom: 2,
        width: 6,
        height: 1.6,
        borderRadius: 1,
        transform: [{ rotate: '45deg' }],
    },
    // 16 or more, or a phone's browser zooms into the field.
    input: { flex: 1, minWidth: 0, fontSize: 16, paddingVertical: 8, paddingHorizontal: 6 },
    clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    list: { paddingBottom: 24 },
    heading: { fontSize: 13, fontWeight: '600', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
    hit: { paddingHorizontal: 16, paddingVertical: 10, gap: 2 },
    line: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
    title: { flex: 1, fontSize: 16, fontWeight: '500' },
    caption: { fontSize: 12 },
    excerpt: { fontSize: 14, lineHeight: 19 },
    nothing: { fontSize: 14, textAlign: 'center', paddingHorizontal: 32, paddingTop: 40 },
});
