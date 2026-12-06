import type { Nullable, UUID } from '@iveri/contracts';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { useChatText } from '../provider/index.js';
import { useConversationSearch } from '../query/index.js';
import { conversationSearchPosition, stepConversationSearch } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

export interface ThreadSearchBarProps {
    conversationId: UUID;
    /** Brings a match's message on screen; the thread loads older messages on the way. */
    onJumpTo: (seq: number) => void;
    onClose: () => void;
}

/**
 * "Search in this conversation" on a phone, under the thread's header: the match on screen and its place counted
 * from the newest, steps up the thread (earlier) and down it (later). The keyboard's return key goes to the
 * earlier match, as a reader searching a thread reads back through it.
 */
export function ThreadSearchBar({
    conversationId,
    onJumpTo,
    onClose,
}: Readonly<ThreadSearchBarProps>): React.JSX.Element {
    const t = useChatText();
    const { theme } = useChatNative();
    const c = theme.color;
    const [input, setInput] = useState('');
    const [chosen, setChosen] = useState<Nullable<UUID>>(null);
    const search = useConversationSearch(conversationId, input);
    const { hit, position, count } = conversationSearchPosition(search.results, chosen);
    const older = stepConversationSearch(search.results, hit?.messageId ?? null, 'older');
    const newer = stepConversationSearch(search.results, hit?.messageId ?? null, 'newer');
    const field = useRef<React.ComponentRef<typeof TextInput>>(null);

    // The bar opens because somebody asked to type into it.
    useEffect(() => {
        field.current?.focus();
    }, []);

    // The latest jump, read by the effect so it runs when the match changes, not when the thread re-renders.
    const jumpRef = useRef(onJumpTo);
    useEffect(() => {
        jumpRef.current = onJumpTo;
    }, [onJumpTo]);
    const seq = hit?.seq ?? null;
    useEffect(() => {
        if (seq !== null) jumpRef.current(seq);
    }, [seq]);

    const status = !search.isActive
        ? null
        : search.isError
          ? t('chat.thread.search.error')
          : count === 0
            ? search.isFetching
                ? null
                : t('chat.thread.search.none')
            : t('chat.thread.search.position', { index: position, count });

    const step = (label: string, glyph: string, target: Nullable<UUID>): React.JSX.Element => (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ disabled: target === null }}
            disabled={target === null}
            hitSlop={6}
            onPress={() => {
                setChosen(target);
            }}
            style={[styles.step, { opacity: target === null ? 0.35 : 1 }]}
        >
            <ChatText style={[styles.glyph, { color: c.ink }]}>{glyph}</ChatText>
        </Pressable>
    );

    return (
        <View style={[styles.bar, { backgroundColor: c.surface, borderBottomColor: c.line }]}>
            <TextInput
                ref={field}
                value={input}
                accessibilityLabel={t('chat.thread.search.open')}
                placeholder={t('chat.thread.search.placeholder')}
                placeholderTextColor={c.faint}
                returnKeyType="search"
                autoCorrect={false}
                onChangeText={(value) => {
                    setInput(value);
                    setChosen(null);
                }}
                onSubmitEditing={() => {
                    if (older !== null) setChosen(older);
                }}
                style={[styles.input, { backgroundColor: c.canvas, color: c.ink, borderRadius: theme.radius.control }]}
            />
            {status !== null && (
                <ChatText accessibilityLiveRegion="polite" style={[styles.status, { color: c.muted }]}>
                    {status}
                </ChatText>
            )}
            {step(t('chat.thread.search.older'), '↑', older)}
            {step(t('chat.thread.search.newer'), '↓', newer)}
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('chat.thread.search.close')}
                hitSlop={6}
                onPress={onClose}
                style={styles.step}
            >
                <ChatText style={[styles.glyph, { color: c.muted }]}>×</ChatText>
            </Pressable>
        </View>
    );
}

const styles = StyleSheet.create({
    bar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    input: { flex: 1, minWidth: 0, fontSize: 16, paddingHorizontal: 12, paddingVertical: 8 },
    // A sentence ("No messages match.") wraps inside at most 45% of the bar rather than squeezing the field away.
    status: { flexShrink: 1, maxWidth: '45%', fontSize: 13, paddingHorizontal: 4, fontVariant: ['tabular-nums'] },
    step: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
    glyph: { fontSize: 20 },
});
