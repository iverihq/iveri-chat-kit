import type { UUID } from '@iveri/contracts';
import type { ChatChecklistEntry } from '@iveri/contracts/chat';
import { Pressable, StyleSheet, View } from 'react-native';

import { useChatContext, useChatText } from '../provider/index.js';
import { useChecklists } from '../query/index.js';
import { formatNumber } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

export interface NativeChecklistListProps {
    conversationId: UUID;
    /** Opens the conversation at the list. Without it the lists are only read. */
    onOpen?: (entry: ChatChecklistEntry) => void;
}

/** A conversation's shared lists on a phone, newest first, with how much of each is done. */
export function ChecklistList({ conversationId, onOpen }: Readonly<NativeChecklistListProps>): React.JSX.Element {
    const t = useChatText();
    const { locale } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const checklists = useChecklists(conversationId);

    if (checklists.isError) {
        return (
            <View style={styles.message}>
                <ChatText accessibilityRole="alert" style={[styles.text, { color: c.inkSoft }]}>
                    {t('chat.checklist.list-failed')}
                </ChatText>
                <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                        void checklists.refetch();
                    }}
                    style={styles.retry}
                >
                    <ChatText style={{ fontSize: 15, fontWeight: '600', color: c.accent }}>
                        {t('chat.common.retry')}
                    </ChatText>
                </Pressable>
            </View>
        );
    }

    if (checklists.data === undefined || checklists.data.checklists.length === 0) {
        return (
            <View style={styles.message}>
                <ChatText style={[styles.text, { color: c.muted }]}>
                    {t(checklists.data === undefined ? 'chat.common.loading' : 'chat.checklist.group-empty')}
                </ChatText>
            </View>
        );
    }

    return (
        <View>
            {checklists.data.checklists.map((entry) => (
                <Pressable
                    key={entry.messageId}
                    accessibilityRole={onOpen === undefined ? undefined : 'button'}
                    disabled={onOpen === undefined}
                    onPress={() => {
                        onOpen?.(entry);
                    }}
                    style={({ pressed }) => [styles.row, pressed && { backgroundColor: c.raised }]}
                >
                    <ChatText numberOfLines={2} style={[styles.title, { color: c.ink }]}>
                        {entry.title}
                    </ChatText>
                    <ChatText style={[styles.caption, { color: c.muted }]}>
                        {t('chat.checklist.progress', {
                            done: formatNumber(entry.doneCount, locale),
                            total: formatNumber(entry.itemCount, locale),
                        })}
                    </ChatText>
                </Pressable>
            ))}
        </View>
    );
}

const styles = StyleSheet.create({
    row: { gap: 2, paddingHorizontal: 16, paddingVertical: 10 },
    title: { fontSize: 16, fontWeight: '600' },
    text: { fontSize: 14, lineHeight: 20 },
    caption: { fontSize: 12, lineHeight: 17 },
    message: { paddingHorizontal: 16, paddingVertical: 12, alignItems: 'flex-start' },
    retry: { paddingVertical: 10 },
});
