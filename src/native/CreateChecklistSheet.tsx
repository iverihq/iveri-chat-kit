import type { UUID } from '@iveri/contracts';
import {
    CHAT_CHECKLIST_ITEM_MAX_LENGTH,
    CHAT_CHECKLIST_MAX_ITEMS,
    CHAT_CHECKLIST_TITLE_MAX_LENGTH,
} from '@iveri/contracts/chat';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { createClientMessageId } from '../client/index.js';
import { useChatContext, useChatText } from '../provider/index.js';
import { useSendChecklist } from '../query/index.js';
import { checklistDraftItems, checklistDraftProblem, describeChecklistError } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { FolderSheetModal } from './FolderSheets.js';
import { useChatNative } from './native-context.js';
import { Sheet, SheetAction } from './Sheet.js';

interface DraftItem {
    key: string;
    text: string;
}

const newItem = (): DraftItem => ({ key: createClientMessageId(), text: '' });

export interface CreateChecklistSheetProps {
    conversationId: UUID;
    onClose: () => void;
}

/** Writing a shared list on a phone: the web dialog's rules, where the keyboard's return goes to a new row. */
export function CreateChecklistSheet({
    conversationId,
    onClose,
}: Readonly<CreateChecklistSheetProps>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const send = useSendChecklist(conversationId);
    const [name, setName] = useState('');
    const [items, setItems] = useState<DraftItem[]>(() => [newItem(), newItem(), newItem()]);
    const [focusKey, setFocusKey] = useState<string | null>(null);
    const [problem, setProblem] = useState<string | null>(null);
    const [clientMessageId] = useState(createClientMessageId);
    const input = [styles.input, { borderColor: c.line, color: c.ink }];

    const addAfter = (index: number): void => {
        if (items.length >= CHAT_CHECKLIST_MAX_ITEMS) return;
        const added = newItem();
        setItems([...items.slice(0, index + 1), added, ...items.slice(index + 1)]);
        setFocusKey(added.key);
    };

    const submit = async (): Promise<void> => {
        const texts = items.map((item) => item.text);
        const wrong = checklistDraftProblem(name, texts);
        if (wrong !== null) {
            setProblem(t(wrong.key, wrong.values));

            return;
        }
        setProblem(null);
        try {
            await send.mutateAsync({ clientMessageId, title: name.trim(), items: checklistDraftItems(texts) });
            onClose();
        } catch (error: unknown) {
            setProblem(describeChecklistError(error, translate));
        }
    };

    return (
        <FolderSheetModal onClose={onClose}>
            <Sheet
                title={t('chat.checklist.create.title')}
                problem={problem}
                isLong
                actions={
                    <>
                        <SheetAction label={t('chat.common.cancel')} onPress={onClose} />
                        <SheetAction
                            label={t('chat.checklist.create.send')}
                            tone="primary"
                            disabled={send.isPending}
                            onPress={() => {
                                void submit();
                            }}
                        />
                    </>
                }
            >
                <ChatText style={[styles.label, { color: c.inkSoft }]}>{t('chat.checklist.create.name')}</ChatText>
                <TextInput
                    value={name}
                    onChangeText={setName}
                    maxLength={CHAT_CHECKLIST_TITLE_MAX_LENGTH}
                    accessibilityLabel={t('chat.checklist.create.name')}
                    style={input}
                />
                <ChatText style={[styles.label, { color: c.inkSoft }]}>{t('chat.checklist.create.items')}</ChatText>
                {items.map((item, index) => (
                    <View key={item.key} style={styles.row}>
                        <TextInput
                            value={item.text}
                            autoFocus={item.key === focusKey}
                            maxLength={CHAT_CHECKLIST_ITEM_MAX_LENGTH}
                            accessibilityLabel={t('chat.checklist.create.item', { number: index + 1 })}
                            placeholder={t('chat.checklist.create.item', { number: index + 1 })}
                            placeholderTextColor={c.faint}
                            returnKeyType="next"
                            submitBehavior="submit"
                            onChangeText={(value) => {
                                setItems((current) =>
                                    current.map((entry) =>
                                        entry.key === item.key ? { ...entry, text: value } : entry,
                                    ),
                                );
                            }}
                            onSubmitEditing={() => {
                                addAfter(index);
                            }}
                            style={[input, styles.itemInput]}
                        />
                        {items.length > 1 && (
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={t('chat.checklist.create.remove-item', { number: index + 1 })}
                                onPress={() => {
                                    setItems((current) => current.filter((entry) => entry.key !== item.key));
                                }}
                                style={styles.remove}
                            >
                                <ChatText style={{ color: c.muted }}>✕</ChatText>
                            </Pressable>
                        )}
                    </View>
                ))}
                {items.length < CHAT_CHECKLIST_MAX_ITEMS && (
                    <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                            addAfter(items.length - 1);
                        }}
                        style={styles.add}
                    >
                        <ChatText style={[styles.label, { color: c.link }]}>
                            {`＋ ${t('chat.checklist.create.add-item')}`}
                        </ChatText>
                    </Pressable>
                )}
            </Sheet>
        </FolderSheetModal>
    );
}

const styles = StyleSheet.create({
    label: { fontSize: 14, fontWeight: '500' },
    input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    itemInput: { flex: 1 },
    remove: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
    add: { minHeight: 40, justifyContent: 'center', alignSelf: 'flex-start' },
});
