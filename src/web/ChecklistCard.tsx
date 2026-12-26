import type { UUID } from '@iveri/contracts';
import { CHAT_CHECKLIST_MAX_ITEMS } from '@iveri/contracts/chat';
import type { ChatChecklist, ChatChecklistItem, ChatMessage, NewChatChecklistItem } from '@iveri/contracts/chat';
import { useRef, useState } from 'react';

import { createClientMessageId } from '../client/index.js';
import { useChatContext, useChatText } from '../provider/index.js';
import { useAddChecklistItems, useRemoveChecklistItem, useTickChecklistItem } from '../query/index.js';
import {
    checklistItemNote,
    describeChecklistError,
    doneCount,
    itemToAdd,
    newItemProblem,
    formatNumber,
} from '../util/index.js';

import { ChecklistIcon, CloseIcon, PlusIcon } from './icons.js';
import { CARD_WIDTH, cn, FOCUS_RING, ICON_BUTTON } from './style.js';

export interface ChecklistCardProps {
    message: ChatMessage & { checklist: ChatChecklist };
}

function ChecklistRow({
    item,
    author,
    canChange,
    isRemoving,
    onTick,
    onRemove,
}: Readonly<{
    item: ChatChecklistItem;
    /** Who sent the list. */
    author: string | null;
    canChange: boolean;
    isRemoving: boolean;
    onTick: (itemId: UUID, isDone: boolean) => void;
    onRemove: (itemId: UUID) => void;
}>): React.JSX.Element {
    const t = useChatText();
    const isDone = item.doneAt !== null;
    const note = checklistItemNote(item, author);

    return (
        <li className="flex items-start gap-1">
            <label
                className={cn(
                    'flex min-h-9 min-w-0 flex-1 items-start gap-2.5 rounded-chat-control py-1.5',
                    canChange && 'cursor-pointer',
                )}
            >
                <input
                    type="checkbox"
                    checked={isDone}
                    disabled={!canChange}
                    onChange={() => {
                        onTick(item.id, !isDone);
                    }}
                    className={cn('mt-0.5 h-5 w-5 shrink-0 accent-chat-accent', FOCUS_RING)}
                />
                <span className="flex min-w-0 flex-col">
                    <span
                        className={cn(
                            'text-body break-words [overflow-wrap:anywhere]',
                            isDone ? 'text-chat-muted line-through' : 'text-chat-ink',
                        )}
                    >
                        {item.text}
                    </span>
                    {note !== null && (
                        <span className="text-caption break-words text-chat-muted">{t(note.key, note.values)}</span>
                    )}
                </span>
            </label>
            {canChange && item.canRemove && (
                <button
                    type="button"
                    aria-label={t('chat.checklist.remove', { text: item.text })}
                    title={t('chat.checklist.remove', { text: item.text })}
                    disabled={isRemoving}
                    onClick={() => {
                        onRemove(item.id);
                    }}
                    className={cn(ICON_BUTTON, 'h-9 w-9 shrink-0 text-chat-faint')}
                >
                    <CloseIcon className="h-3.5 w-3.5" />
                </button>
            )}
        </li>
    );
}

/**
 * A shared list in a conversation: everybody ticks things off, adds more, and takes off what is theirs. A tick shows at
 * once, since a list is used one thing after another. What may be done comes from `chat-api` (`canChange`, `canRemove`).
 */
export function ChecklistCard({ message }: Readonly<ChecklistCardProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale } = useChatContext();
    const checklist = message.checklist;
    const tick = useTickChecklistItem(message.conversationId);
    const add = useAddChecklistItems();
    const remove = useRemoveChecklistItem();
    const [text, setText] = useState('');
    const [problem, setProblem] = useState<string | null>(null);
    const adding = useRef<NewChatChecklistItem | null>(null);
    const error = tick.error ?? remove.error;

    const submit = async (): Promise<void> => {
        if (text.trim().length === 0 || add.isPending) return;
        const wrong = newItemProblem([text]);
        if (wrong !== null) {
            setProblem(t(wrong.key, wrong.values));

            return;
        }
        setProblem(null);
        adding.current = itemToAdd(text, adding.current, createClientMessageId);
        try {
            await add.mutateAsync({ messageId: message.id, items: [adding.current] });
            adding.current = null;
            setText('');
        } catch (failure: unknown) {
            setProblem(describeChecklistError(failure, translate));
        }
    };

    return (
        <div className={cn('flex flex-col gap-2', CARD_WIDTH)}>
            <p className="flex items-center gap-1.5 text-caption font-semibold text-chat-muted">
                <ChecklistIcon className="h-4 w-4" />
                {t('chat.checklist.label')}
            </p>
            <p className="text-body font-semibold break-words text-chat-ink [overflow-wrap:anywhere]">{message.body}</p>
            <ul aria-label={message.body ?? t('chat.checklist.label')} className="flex flex-col">
                {checklist.items.map((item) => (
                    <ChecklistRow
                        key={item.id}
                        item={item}
                        author={message.sender?.displayName ?? null}
                        canChange={checklist.canChange}
                        isRemoving={remove.isPending}
                        onTick={(itemId, isDone) => {
                            tick.mutate({ messageId: message.id, itemId, isDone });
                        }}
                        onRemove={(itemId) => {
                            remove.mutate({ messageId: message.id, itemId });
                        }}
                    />
                ))}
            </ul>
            {checklist.canChange && checklist.items.length < CHAT_CHECKLIST_MAX_ITEMS && (
                <form
                    className="flex items-center gap-1 border-t border-chat-line pt-1"
                    onSubmit={(event) => {
                        event.preventDefault();
                        void submit();
                    }}
                >
                    <input
                        value={text}
                        aria-label={t('chat.checklist.add')}
                        placeholder={t('chat.checklist.add')}
                        enterKeyHint="done"
                        onChange={(event) => {
                            setText(event.target.value);
                            setProblem(null);
                        }}
                        className="min-h-9 w-0 min-w-0 flex-1 bg-transparent text-body text-chat-ink outline-hidden placeholder:text-chat-muted"
                    />
                    <button
                        type="submit"
                        aria-label={t('chat.checklist.add')}
                        disabled={text.trim().length === 0 || add.isPending}
                        className={cn(ICON_BUTTON, 'h-9 w-9 shrink-0')}
                    >
                        <PlusIcon className="h-4.5 w-4.5" />
                    </button>
                </form>
            )}
            {(problem !== null || error !== null) && (
                <p role="alert" className="text-caption text-critical">
                    {problem ?? describeChecklistError(error, translate)}
                </p>
            )}
            <p className="text-caption text-chat-muted tabular-nums">
                {t('chat.checklist.progress', {
                    done: formatNumber(doneCount(checklist), locale),
                    total: formatNumber(checklist.items.length, locale),
                })}
            </p>
        </div>
    );
}
