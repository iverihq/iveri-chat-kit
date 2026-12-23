import type { UUID } from '@iveri/contracts';
import { CHAT_CHECKLIST_ITEM_MAX_LENGTH } from '@iveri/contracts/chat';
import type { NewChatChecklistItem } from '@iveri/contracts/chat';
import { useRef, useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';

import { createClientMessageId } from '../client/index.js';
import { useChatContext, useChatText } from '../provider/index.js';
import { useAddChecklistItems } from '../query/index.js';
import { describeChecklistError, itemToAdd } from '../util/index.js';

import { FolderSheetModal } from './FolderSheets.js';
import { useChatNative } from './native-context.js';
import { Sheet, SheetAction } from './Sheet.js';

/**
 * Adding to a list on a phone, in a sheet that stays over the keyboard rather than a field inside the thread. It stays
 * open with an empty field after each thing, since a list is usually added to several at a time.
 */
export function AddChecklistItemSheet({
    messageId,
    onClose,
}: Readonly<{ messageId: UUID; onClose: () => void }>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const add = useAddChecklistItems();
    const [text, setText] = useState('');
    const [problem, setProblem] = useState<string | null>(null);
    const adding = useRef<NewChatChecklistItem | null>(null);
    const isEmpty = text.trim().length === 0;

    const submit = async (): Promise<void> => {
        if (isEmpty || add.isPending) return;
        setProblem(null);
        adding.current = itemToAdd(text, adding.current, createClientMessageId);
        try {
            await add.mutateAsync({ messageId, items: [adding.current] });
            adding.current = null;
            setText('');
        } catch (error: unknown) {
            setProblem(describeChecklistError(error, translate));
        }
    };

    return (
        <FolderSheetModal onClose={onClose}>
            <Sheet
                title={t('chat.checklist.add')}
                problem={problem}
                actions={
                    <>
                        <SheetAction label={t('chat.common.close')} onPress={onClose} />
                        <SheetAction
                            label={t('chat.checklist.create.add-item')}
                            tone="primary"
                            disabled={isEmpty || add.isPending}
                            onPress={() => {
                                void submit();
                            }}
                        />
                    </>
                }
            >
                <TextInput
                    value={text}
                    autoFocus
                    maxLength={CHAT_CHECKLIST_ITEM_MAX_LENGTH}
                    accessibilityLabel={t('chat.checklist.add')}
                    returnKeyType="done"
                    submitBehavior="submit"
                    onChangeText={(value) => {
                        setText(value);
                        setProblem(null);
                    }}
                    onSubmitEditing={() => {
                        void submit();
                    }}
                    style={[styles.input, { borderColor: c.line, color: c.ink }]}
                />
            </Sheet>
        </FolderSheetModal>
    );
}

const styles = StyleSheet.create({
    input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
});
