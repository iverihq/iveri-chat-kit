import type { UUID } from '@iveri/contracts';
import {
    CHAT_CHECKLIST_ITEM_MAX_LENGTH,
    CHAT_CHECKLIST_MAX_ITEMS,
    CHAT_CHECKLIST_TITLE_MAX_LENGTH,
} from '@iveri/contracts/chat';
import { useId, useState } from 'react';

import { createClientMessageId } from '../client/index.js';
import { useChatContext, useChatText } from '../provider/index.js';
import { useSendChecklist } from '../query/index.js';
import { checklistDraftItems, checklistDraftProblem, describeChecklistError } from '../util/index.js';

import { ChatDialog } from './ChatDialog.js';
import { CloseIcon, PlusIcon } from './icons.js';
import { cn, FOCUS_RING, ICON_BUTTON, PRIMARY_BUTTON, QUIET_BUTTON, TEXT_INPUT } from './style.js';

interface DraftItem {
    /** Kept across edits so a field keeps its focus when one above it is removed. */
    key: string;
    text: string;
}

const newItem = (text = ''): DraftItem => ({ key: createClientMessageId(), text });

export interface CreateChecklistDialogProps {
    conversationId: UUID;
    onClose: () => void;
}

/**
 * Writing a shared list: a name and what is on it. Enter goes to the next row, and several lines pasted into a row
 * become a row each, since a list is usually already written down somewhere. More can be added once it is sent.
 */
export function CreateChecklistDialog({
    conversationId,
    onClose,
}: Readonly<CreateChecklistDialogProps>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const send = useSendChecklist(conversationId);
    const nameId = useId();
    const [name, setName] = useState('');
    const [items, setItems] = useState<DraftItem[]>(() => [newItem(), newItem(), newItem()]);
    /** The row Enter or "Add an item" has just made, which takes the focus as it appears. */
    const [focusKey, setFocusKey] = useState<string | null>(null);
    const [problem, setProblem] = useState<string | null>(null);
    // One id for this draft, so a send whose answer was lost and is tried again makes one list.
    const [clientMessageId] = useState(createClientMessageId);

    const addAfter = (index: number): void => {
        if (items.length >= CHAT_CHECKLIST_MAX_ITEMS) return;
        const added = newItem();
        setItems([...items.slice(0, index + 1), added, ...items.slice(index + 1)]);
        setFocusKey(added.key);
    };

    const paste = (index: number, pasted: string): boolean => {
        const lines = checklistDraftItems(pasted.split(/\r?\n/u));
        if (lines.length < 2) return false;
        const before = items[index].text.trim().length === 0 ? items.slice(0, index) : items.slice(0, index + 1);
        // The empty rows below are filled rather than pushed down.
        const after = items.slice(index + 1).filter((item) => item.text.trim().length > 0);
        setItems([...before, ...lines.map((line) => newItem(line)), ...after]);

        return true;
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
        <ChatDialog
            title={t('chat.checklist.create.title')}
            onClose={onClose}
            footer={
                <>
                    <button type="button" className={QUIET_BUTTON} onClick={onClose}>
                        {t('chat.common.cancel')}
                    </button>
                    <button
                        type="button"
                        className={PRIMARY_BUTTON}
                        disabled={send.isPending}
                        onClick={() => {
                            void submit();
                        }}
                    >
                        {t('chat.checklist.create.send')}
                    </button>
                </>
            }
        >
            <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                    <label htmlFor={nameId} className="text-label font-medium text-chat-ink-soft">
                        {t('chat.checklist.create.name')}
                    </label>
                    <input
                        id={nameId}
                        value={name}
                        autoFocus
                        maxLength={CHAT_CHECKLIST_TITLE_MAX_LENGTH}
                        onChange={(event) => {
                            setName(event.target.value);
                        }}
                        className={TEXT_INPUT}
                    />
                </div>
                <fieldset className="flex flex-col gap-2">
                    <legend className="pb-2 text-label font-medium text-chat-ink-soft">
                        {t('chat.checklist.create.items')}
                    </legend>
                    {items.map((item, index) => (
                        <div key={item.key} className="flex items-center gap-1.5">
                            <input
                                value={item.text}
                                autoFocus={item.key === focusKey}
                                maxLength={CHAT_CHECKLIST_ITEM_MAX_LENGTH}
                                aria-label={t('chat.checklist.create.item', { number: index + 1 })}
                                placeholder={t('chat.checklist.create.item', { number: index + 1 })}
                                onChange={(event) => {
                                    const value = event.target.value;
                                    setItems((current) =>
                                        current.map((entry) =>
                                            entry.key === item.key ? { ...entry, text: value } : entry,
                                        ),
                                    );
                                }}
                                onKeyDown={(event) => {
                                    // Enter while an input method is composing a word belongs to that word.
                                    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                                    event.preventDefault();
                                    addAfter(index);
                                }}
                                onPaste={(event) => {
                                    if (paste(index, event.clipboardData.getData('text'))) event.preventDefault();
                                }}
                                className={TEXT_INPUT}
                            />
                            {items.length > 1 && (
                                <button
                                    type="button"
                                    aria-label={t('chat.checklist.create.remove-item', { number: index + 1 })}
                                    onClick={() => {
                                        setItems((current) => current.filter((entry) => entry.key !== item.key));
                                    }}
                                    className={ICON_BUTTON}
                                >
                                    <CloseIcon className="h-4 w-4" />
                                </button>
                            )}
                        </div>
                    ))}
                    {items.length < CHAT_CHECKLIST_MAX_ITEMS && (
                        <button
                            type="button"
                            onClick={() => {
                                addAfter(items.length - 1);
                            }}
                            className={cn(
                                'flex items-center gap-1.5 self-start rounded-chat-control px-1 py-1 text-small font-semibold text-chat-link hover:underline',
                                FOCUS_RING,
                            )}
                        >
                            <PlusIcon className="h-4 w-4" />
                            {t('chat.checklist.create.add-item')}
                        </button>
                    )}
                </fieldset>
                {problem !== null && (
                    <p role="alert" className="text-small text-critical">
                        {problem}
                    </p>
                )}
            </div>
        </ChatDialog>
    );
}
