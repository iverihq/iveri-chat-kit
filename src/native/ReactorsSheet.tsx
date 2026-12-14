import type { ChatMessage } from '@iveri/contracts/chat';
import { ScrollView, StyleSheet, View } from 'react-native';

import { useChatContext, useChatText } from '../provider/index.js';
import { useMessageReactors } from '../query/index.js';
import { personName } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

/** Who reacted to a message, inside the thread's sheet: each emoji with the people who chose it. */
export function ReactorsSheet({ message }: Readonly<{ message: ChatMessage }>): React.JSX.Element {
    const t = useChatText();
    const { translate, currentUserId } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const reactors = useMessageReactors(message.id, true);

    return (
        <View>
            <ChatText style={[styles.title, { color: c.ink }]}>{t('chat.reaction.people-title')}</ChatText>
            {reactors.isError && (
                <ChatText accessibilityRole="alert" style={[styles.line, { color: c.critical }]}>
                    {t('chat.reaction.people-failed')}
                </ChatText>
            )}
            {reactors.isPending && (
                <ChatText style={[styles.line, { color: c.muted }]}>{t('chat.common.loading')}</ChatText>
            )}
            <ScrollView style={styles.list}>
                {(reactors.data?.reactions ?? []).map((entry) => (
                    <View key={entry.emoji} style={styles.group}>
                        <ChatText style={[styles.heading, { color: c.ink }]}>
                            {entry.emoji} {t('chat.reaction.people-count', { count: entry.people.length })}
                        </ChatText>
                        {entry.people.map((person) => (
                            <ChatText key={person.userId} style={[styles.line, { color: c.inkSoft }]}>
                                {person.userId === currentUserId ? t('chat.common.you') : personName(person, translate)}
                            </ChatText>
                        ))}
                    </View>
                ))}
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    title: { fontSize: 17, fontWeight: '600', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 8 },
    list: { maxHeight: 360 },
    group: { paddingHorizontal: 20, paddingVertical: 6, gap: 2 },
    heading: { fontSize: 15, fontWeight: '600' },
    line: { fontSize: 15, paddingVertical: 2, paddingHorizontal: 0 },
});
