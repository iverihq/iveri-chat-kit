import type { UUID } from '@iveri/contracts';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { ChatDeleteScope } from '../client/index.js';
import { useChatContext, useChatText } from '../provider/index.js';
import { useDeleteMessages } from '../query/index.js';
import { describeError } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

export interface DeleteMessagesSheetProps {
    conversationId: UUID;
    messageIds: UUID[];
    /** Whether each of them may be deleted for everyone. Otherwise only "for me" is offered. */
    canDeleteForEveryone: boolean;
    onDeleted: () => void;
}

/** Deleting everything chosen, inside the thread's sheet: for me, or for everyone where every one of them allows it. */
export function DeleteMessagesSheet({
    conversationId,
    messageIds,
    canDeleteForEveryone,
    onDeleted,
}: Readonly<DeleteMessagesSheetProps>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const deletion = useDeleteMessages(conversationId);
    // Fixed when the sheet opens: what is chosen drops out of the thread as soon as it is deleted.
    const [asked] = useState(messageIds);

    const choice = (label: string, scope: ChatDeleteScope): React.JSX.Element => (
        <Pressable
            accessibilityRole="button"
            disabled={deletion.isPending}
            onPress={() => {
                deletion.mutate({ messageIds: asked, scope }, { onSuccess: onDeleted });
            }}
            style={({ pressed }) => [
                styles.item,
                pressed && { backgroundColor: c.raised },
                deletion.isPending && { opacity: 0.5 },
            ]}
        >
            <ChatText style={{ fontSize: 16, color: c.critical }}>{label}</ChatText>
        </Pressable>
    );

    return (
        <View>
            <ChatText accessibilityRole="header" style={[styles.title, { color: c.ink }]}>
                {t('chat.selection.delete-title', { count: asked.length })}
            </ChatText>
            <ChatText style={[styles.body, { color: c.muted }]}>
                {t(canDeleteForEveryone ? 'chat.selection.delete-body-choice' : 'chat.selection.delete-body-me')}
            </ChatText>
            {deletion.error !== null && (
                <ChatText accessibilityRole="alert" style={[styles.body, { color: c.critical }]}>
                    {describeError(deletion.error, translate)}
                </ChatText>
            )}
            {canDeleteForEveryone && choice(t('chat.action.delete-for-everyone'), 'everyone')}
            {choice(t('chat.action.delete-for-me'), 'me')}
        </View>
    );
}

const styles = StyleSheet.create({
    title: { fontSize: 18, fontWeight: '600', paddingHorizontal: 20, paddingBottom: 4 },
    body: { fontSize: 14, lineHeight: 20, paddingHorizontal: 20, paddingBottom: 8 },
    item: { paddingHorizontal: 20, paddingVertical: 14 },
});
