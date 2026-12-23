import { CHAT_CHECKLIST_MAX_ITEMS } from '@iveri/contracts/chat';
import type { ChatChecklist, ChatMessage } from '@iveri/contracts/chat';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useChatContext, useChatText } from '../provider/index.js';
import { useRemoveChecklistItem, useTickChecklistItem } from '../query/index.js';
import { checklistItemNote, describeChecklistError, doneCount } from '../util/index.js';

import { AddChecklistItemSheet } from './AddChecklistItemSheet.js';
import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

export interface NativeChecklistCardProps {
    message: ChatMessage & { checklist: ChatChecklist };
}

/** A shared list on a phone, drawn from the same rules as the web card. */
export function ChecklistCard({ message }: Readonly<NativeChecklistCardProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const checklist = message.checklist;
    const tick = useTickChecklistItem(message.conversationId);
    const remove = useRemoveChecklistItem();
    const [isAdding, setIsAdding] = useState(false);
    const error = tick.error ?? remove.error;
    const format = new Intl.NumberFormat(locale);

    return (
        <View style={styles.card}>
            <ChatText style={[styles.eyebrow, { color: c.muted }]}>{t('chat.checklist.label')}</ChatText>
            <ChatText style={[styles.title, { color: c.ink }]}>{message.body}</ChatText>
            {checklist.items.map((item) => {
                const isDone = item.doneAt !== null;
                const note = checklistItemNote(item, message.sender?.displayName ?? null);

                return (
                    <View key={item.id} style={styles.row}>
                        <Pressable
                            accessibilityRole="checkbox"
                            accessibilityLabel={item.text}
                            accessibilityHint={note === null ? undefined : t(note.key, note.values)}
                            aria-checked={isDone}
                            aria-disabled={!checklist.canChange}
                            disabled={!checklist.canChange}
                            onPress={() => {
                                tick.mutate({ messageId: message.id, itemId: item.id, isDone: !isDone });
                            }}
                            style={styles.item}
                        >
                            <View
                                style={[
                                    styles.box,
                                    {
                                        borderColor: isDone ? c.accent : c.lineStrong,
                                        backgroundColor: isDone ? c.accent : c.surface,
                                    },
                                ]}
                            >
                                {isDone && <ChatText style={[styles.tick, { color: c.accentInk }]}>✓</ChatText>}
                            </View>
                            <View style={styles.words}>
                                <ChatText
                                    style={[
                                        styles.text,
                                        {
                                            color: isDone ? c.muted : c.ink,
                                            textDecorationLine: isDone ? 'line-through' : 'none',
                                        },
                                    ]}
                                >
                                    {item.text}
                                </ChatText>
                                {note !== null && (
                                    <ChatText style={[styles.caption, { color: c.muted }]}>
                                        {t(note.key, note.values)}
                                    </ChatText>
                                )}
                            </View>
                        </Pressable>
                        {checklist.canChange && item.canRemove && (
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={t('chat.checklist.remove', { text: item.text })}
                                disabled={remove.isPending}
                                onPress={() => {
                                    remove.mutate({ messageId: message.id, itemId: item.id });
                                }}
                                style={styles.remove}
                            >
                                <ChatText style={{ fontSize: 13, color: c.muted }}>✕</ChatText>
                            </Pressable>
                        )}
                    </View>
                );
            })}
            {error !== null && (
                <ChatText accessibilityRole="alert" style={[styles.caption, { color: c.critical }]}>
                    {describeChecklistError(error, translate)}
                </ChatText>
            )}
            <View style={styles.footer}>
                <ChatText style={[styles.caption, { color: c.muted }]}>
                    {t('chat.checklist.progress', {
                        done: format.format(doneCount(checklist)),
                        total: format.format(checklist.items.length),
                    })}
                </ChatText>
                {checklist.canChange && checklist.items.length < CHAT_CHECKLIST_MAX_ITEMS && (
                    <Pressable
                        accessibilityRole="button"
                        hitSlop={6}
                        onPress={() => {
                            setIsAdding(true);
                        }}
                        style={styles.link}
                    >
                        <ChatText style={[styles.linkText, { color: c.accent }]}>{t('chat.checklist.add')}</ChatText>
                    </Pressable>
                )}
            </View>
            {isAdding && (
                <AddChecklistItemSheet
                    messageId={message.id}
                    onClose={() => {
                        setIsAdding(false);
                    }}
                />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    card: { gap: 4, minWidth: 220 },
    eyebrow: { fontSize: 12, fontWeight: '600' },
    title: { fontSize: 16, fontWeight: '600', paddingBottom: 2 },
    row: { flexDirection: 'row', alignItems: 'flex-start' },
    item: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: 10, minHeight: 40, paddingVertical: 8 },
    box: {
        width: 22,
        height: 22,
        borderWidth: 1.6,
        borderRadius: 6,
        alignItems: 'center',
        justifyContent: 'center',
    },
    tick: { fontSize: 13, lineHeight: 16, fontWeight: '700' },
    words: { flex: 1, gap: 1 },
    text: { fontSize: 15, lineHeight: 21 },
    caption: { fontSize: 12, lineHeight: 17 },
    remove: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
    footer: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14, paddingTop: 2 },
    link: { minHeight: 32, justifyContent: 'center' },
    linkText: { fontSize: 13, fontWeight: '600' },
});
