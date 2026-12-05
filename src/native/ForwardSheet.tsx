import type { UUID } from '@iveri/contracts';
import { CHAT_FORWARD_TARGETS, type ChatMessage } from '@iveri/contracts/chat';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { useChatContext, useChatText } from '../provider/index.js';
import { useForwardMessage, useInbox } from '../query/index.js';
import { conversationHeading, describeError, describeRefusal, isForwardable } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

export interface ForwardSheetProps {
    message: ChatMessage;
    onClose: () => void;
}

/** Choosing up to five conversations to forward a message into, inside the thread's sheet. */
export function ForwardSheet({ message, onClose }: Readonly<ForwardSheetProps>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const inbox = useInbox('inbox');
    const forward = useForwardMessage();
    const [query, setQuery] = useState('');
    const [selected, setSelected] = useState<UUID[]>([]);
    const [problem, setProblem] = useState<string | null>(null);
    const wanted = query.trim().toLocaleLowerCase();
    const choices = inbox.conversations
        .filter((conversation) => isForwardable(conversation) && conversation.canSend)
        .map((conversation) => ({ conversation, title: conversationHeading(conversation, translate).title }))
        .filter(({ title }) => wanted.length === 0 || title.toLocaleLowerCase().includes(wanted));

    const send = async (): Promise<void> => {
        setProblem(null);
        try {
            const result = await forward.mutateAsync({ messageId: message.id, conversationIds: selected });
            const refused = result.results.filter((outcome) => outcome.refusal !== null);
            if (refused.length === 0) {
                onClose();

                return;
            }
            setProblem(
                [
                    t('chat.forward.some-refused'),
                    ...refused.map((outcome) =>
                        t('chat.forward.refused-one', {
                            title:
                                choices.find(({ conversation }) => conversation.id === outcome.conversationId)?.title ??
                                '',
                            reason: describeRefusal(outcome.refusal, translate),
                        }),
                    ),
                ].join('\n'),
            );
            setSelected(refused.map((outcome) => outcome.conversationId));
        } catch (error: unknown) {
            setProblem(describeError(error, translate));
        }
    };

    return (
        <View style={styles.sheet}>
            <ChatText style={[styles.title, { color: c.ink }]}>{t('chat.forward.title')}</ChatText>
            <ChatText style={[styles.caption, { color: c.muted }]}>
                {t('chat.forward.hint', { max: CHAT_FORWARD_TARGETS })}
            </ChatText>
            <TextInput
                value={query}
                onChangeText={setQuery}
                accessibilityLabel={t('chat.forward.search')}
                placeholder={t('chat.forward.search')}
                placeholderTextColor={c.faint}
                style={[styles.search, { borderColor: c.line, color: c.ink }]}
            />
            <ScrollView style={styles.list} accessibilityLabel={t('chat.forward.choices')}>
                {!inbox.isLoading && choices.length === 0 && (
                    <ChatText style={[styles.caption, { color: c.muted }]}>{t('chat.forward.empty')}</ChatText>
                )}
                {choices.map(({ conversation, title }) => {
                    const chosen = selected.includes(conversation.id);
                    const isFull = !chosen && selected.length >= CHAT_FORWARD_TARGETS;

                    return (
                        <Pressable
                            key={conversation.id}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: chosen, disabled: isFull }}
                            disabled={isFull}
                            onPress={() => {
                                setSelected((current) =>
                                    chosen
                                        ? current.filter((id) => id !== conversation.id)
                                        : [...current, conversation.id],
                                );
                            }}
                            style={[
                                styles.row,
                                chosen && { backgroundColor: c.accentSoft },
                                isFull && { opacity: 0.5 },
                            ]}
                        >
                            <ChatText style={[styles.rowText, { color: c.ink }]} numberOfLines={1}>
                                {title}
                            </ChatText>
                            <ChatText style={{ color: chosen ? c.accent : c.faint }}>{chosen ? '●' : '○'}</ChatText>
                        </Pressable>
                    );
                })}
            </ScrollView>
            {problem !== null && (
                <ChatText accessibilityRole="alert" style={[styles.caption, { color: c.critical }]}>
                    {problem}
                </ChatText>
            )}
            <View style={styles.actions}>
                <Pressable accessibilityRole="button" onPress={onClose} style={styles.button}>
                    <ChatText style={{ color: c.ink, fontSize: 16 }}>{t('chat.common.cancel')}</ChatText>
                </Pressable>
                <Pressable
                    accessibilityRole="button"
                    disabled={selected.length === 0 || forward.isPending}
                    onPress={() => {
                        void send();
                    }}
                    style={[
                        styles.button,
                        { backgroundColor: c.accent, opacity: selected.length === 0 || forward.isPending ? 0.5 : 1 },
                    ]}
                >
                    <ChatText style={{ color: c.accentInk, fontSize: 16, fontWeight: '600' }}>
                        {t('chat.forward.send', { count: selected.length })}
                    </ChatText>
                </Pressable>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    sheet: { paddingHorizontal: 20, gap: 10 },
    title: { fontSize: 18, fontWeight: '600' },
    caption: { fontSize: 13 },
    search: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
    list: { maxHeight: 320 },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 12,
        paddingHorizontal: 8,
        borderRadius: 10,
    },
    rowText: { flex: 1, fontSize: 15 },
    actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
    button: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 },
});
