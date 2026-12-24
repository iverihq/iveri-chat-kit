import { Pressable, StyleSheet, View } from 'react-native';

import { useChatContext, useChatText } from '../provider/index.js';
import type { UnseenMentions } from '../query/index.js';
import { formatUnreadBadge } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

export interface ThreadJumpsProps {
    mentions: UnseenMentions;
    onJumpTo: (seq: number) => void;
    /** Whether the newest message is off the screen. */
    isAwayFromNewest: boolean;
    onJumpToNewest: () => void;
}

/** Over the foot of an open conversation: to the next message that names me, and down to the newest one. */
export function ThreadJumps({
    mentions,
    onJumpTo,
    isAwayFromNewest,
    onJumpToNewest,
}: Readonly<ThreadJumpsProps>): React.JSX.Element | null {
    const t = useChatText();
    const { locale } = useChatContext();
    const c = useChatNative().theme.color;
    const waiting = mentions.seqs.length;

    if (waiting === 0 && !isAwayFromNewest) return null;

    const face = [styles.button, { backgroundColor: c.surface, borderColor: c.line }];

    return (
        <View style={[styles.place, { pointerEvents: 'box-none' }]}>
            {waiting > 0 && (
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('chat.mentions.jump', { count: waiting })}
                    onPress={() => {
                        onJumpTo(mentions.seqs[0]);
                        mentions.markSeen([mentions.seqs[0]]);
                    }}
                    style={({ pressed }) => [face, pressed && { backgroundColor: c.raised }]}
                >
                    <ChatText style={[styles.at, { color: c.accent }]}>@</ChatText>
                    <View style={[styles.badge, { backgroundColor: c.accent }]}>
                        <ChatText style={[styles.count, { color: c.accentInk }]}>
                            {formatUnreadBadge(waiting, locale)}
                        </ChatText>
                    </View>
                </Pressable>
            )}
            {isAwayFromNewest && (
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('chat.thread.jump-latest')}
                    onPress={onJumpToNewest}
                    style={({ pressed }) => [face, pressed && { backgroundColor: c.raised }]}
                >
                    <ChatText style={[styles.arrow, { color: c.inkSoft }]}>↓</ChatText>
                </Pressable>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    place: { position: 'absolute', right: 12, bottom: 10, gap: 12, alignItems: 'center' },
    button: {
        width: 44,
        height: 44,
        borderRadius: 22,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    at: { fontSize: 20, lineHeight: 24, fontWeight: '600' },
    arrow: { fontSize: 20, lineHeight: 24 },
    badge: {
        position: 'absolute',
        top: -6,
        right: -4,
        minWidth: 20,
        height: 20,
        borderRadius: 10,
        paddingHorizontal: 5,
        alignItems: 'center',
        justifyContent: 'center',
    },
    count: { fontSize: 11, lineHeight: 14, fontWeight: '700' },
});
