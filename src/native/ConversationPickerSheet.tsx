import type { Nullable, UUID } from '@iveri/contracts';
import { CHAT_FORWARD_TARGETS } from '@iveri/contracts/chat';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { useChatContext, useChatText } from '../provider/index.js';
import { useInbox } from '../query/index.js';
import { conversationHeading, describeError, isForwardable } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { ChoiceMark } from './ChoiceMark.js';
import { useChatNative } from './native-context.js';
import { SheetAction } from './Sheet.js';

/** What became of one conversation something was sent to; `reason` is null when it went. */
export interface NativeConversationSendOutcome {
    conversationId: UUID;
    reason: Nullable<string>;
}

export interface ConversationPickerSheetProps {
    title: string;
    hint: string;
    isPending: boolean;
    onSend: (conversationIds: UUID[]) => Promise<NativeConversationSendOutcome[]>;
    /** Once everything has gone everywhere it was sent, before `onClose`. */
    onSent?: () => void;
    onClose: () => void;
}

/** Choosing up to five conversations to send something to, inside a sheet the caller draws. */
export function ConversationPickerSheet({
    title,
    hint,
    isPending,
    onSend,
    onSent,
    onClose,
}: Readonly<ConversationPickerSheetProps>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const inbox = useInbox('inbox');
    const [query, setQuery] = useState('');
    const [selected, setSelected] = useState<UUID[]>([]);
    const [problem, setProblem] = useState<string | null>(null);
    const wanted = query.trim().toLocaleLowerCase();
    const all = inbox.conversations
        .filter((conversation) => isForwardable(conversation) && conversation.canSend)
        .map((conversation) => ({ id: conversation.id, name: conversationHeading(conversation, translate).title }));
    const choices = all.filter(({ name }) => wanted.length === 0 || name.toLocaleLowerCase().includes(wanted));

    const send = async (): Promise<void> => {
        setProblem(null);
        try {
            const refused = (await onSend(selected)).filter((outcome) => outcome.reason !== null);
            if (refused.length === 0) {
                onSent?.();
                onClose();

                return;
            }
            setProblem(
                [
                    t('chat.forward.some-refused'),
                    ...refused.map(({ conversationId, reason }) =>
                        t('chat.forward.refused-one', {
                            title: all.find(({ id }) => id === conversationId)?.name ?? '',
                            reason: reason ?? '',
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
            <ChatText accessibilityRole="header" style={[styles.title, { color: c.ink }]}>
                {title}
            </ChatText>
            <ChatText style={[styles.caption, { color: c.muted }]}>{hint}</ChatText>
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
                {choices.map(({ id, name }) => {
                    const chosen = selected.includes(id);
                    const isFull = !chosen && selected.length >= CHAT_FORWARD_TARGETS;

                    return (
                        <Pressable
                            key={id}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: chosen, disabled: isFull }}
                            aria-checked={chosen}
                            disabled={isFull}
                            onPress={() => {
                                setSelected((current) =>
                                    chosen ? current.filter((entry) => entry !== id) : [...current, id],
                                );
                            }}
                            style={[
                                styles.row,
                                chosen && { backgroundColor: c.accentSoft },
                                isFull && { opacity: 0.5 },
                            ]}
                        >
                            <ChatText style={[styles.rowText, { color: c.ink }]} numberOfLines={1}>
                                {name}
                            </ChatText>
                            <ChoiceMark isChosen={chosen} />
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
                <SheetAction label={t('chat.common.cancel')} onPress={onClose} />
                <SheetAction
                    label={t('chat.forward.send', { count: selected.length })}
                    tone="primary"
                    disabled={selected.length === 0 || isPending}
                    onPress={() => {
                        void send();
                    }}
                />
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
    actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
});
