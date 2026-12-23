import type { IsoDateTime, Nullable, UUID } from '@iveri/contracts';
import {
    CHAT_CHECKLIST_ITEM_MAX_LENGTH,
    CHAT_CHECKLIST_MAX_ITEMS,
    CHAT_CHECKLIST_TITLE_MAX_LENGTH,
    ChatChecklistRefusal,
} from '@iveri/contracts/chat';
import type { ChatChecklist, ChatChecklistItem, NewChatChecklistItem } from '@iveri/contracts/chat';

import { isChatApiError } from '../client/index.js';
import type { ChatTranslate } from '../i18n/index.js';

import { describeError, type ChatMessageText } from './refusal.js';

/** How many things on a list are ticked. */
export function doneCount(checklist: Pick<ChatChecklist, 'items'>): number {
    return checklist.items.filter((item) => item.doneAt !== null).length;
}

/**
 * What stands under one thing on a list: who ticked it, or who added it when that was not `author`, who sent the list.
 * Naming the author beside everything they put on it would say nothing.
 */
export function checklistItemNote(item: ChatChecklistItem, author: Nullable<string>): Nullable<ChatMessageText> {
    if (item.doneAt !== null) {
        return item.doneByName === null ? null : { key: 'chat.checklist.done-by', values: { name: item.doneByName } };
    }

    return item.addedByName === null || item.addedByName === author
        ? null
        : { key: 'chat.checklist.added-by', values: { name: item.addedByName } };
}

/** The list as it will read once my tick lands, drawn at once and put back if `chat-api` refuses. */
export function applyMyTick(
    checklist: ChatChecklist,
    { itemId, isDone, name, now }: { itemId: UUID; isDone: boolean; name: Nullable<string>; now: Date },
): ChatChecklist {
    const doneAt: Nullable<IsoDateTime> = isDone ? now.toISOString() : null;

    return {
        ...checklist,
        items: checklist.items.map((item) =>
            // Ticked by somebody else meanwhile: it stays theirs, as it does in `chat-api`.
            item.id !== itemId || (item.doneAt !== null) === isDone
                ? item
                : { ...item, doneAt, doneByName: isDone ? name : null },
        ),
    };
}

/** What a draft sends: trimmed, the empty rows left out. */
export function checklistDraftItems(items: readonly string[]): string[] {
    return items.map((item) => item.trim()).filter((item) => item.length > 0);
}

/** Why a list being written cannot be sent yet, or null when it can. */
export function checklistDraftProblem(name: string, items: readonly string[]): Nullable<ChatMessageText> {
    const wanted = checklistDraftItems(items);

    if (name.trim().length === 0) return { key: 'chat.checklist.problem.name' };
    if (name.trim().length > CHAT_CHECKLIST_TITLE_MAX_LENGTH) {
        return { key: 'chat.checklist.problem.name-too-long', values: { max: CHAT_CHECKLIST_TITLE_MAX_LENGTH } };
    }
    if (wanted.length === 0) return { key: 'chat.checklist.problem.empty' };
    if (wanted.length > CHAT_CHECKLIST_MAX_ITEMS) {
        return { key: 'chat.checklist.problem.full', values: { max: CHAT_CHECKLIST_MAX_ITEMS } };
    }

    return newItemProblem(wanted);
}

/** Why these cannot go on a list, or null. How full the list is, `chat-api` decides: somebody may be adding too. */
export function newItemProblem(items: readonly string[]): Nullable<ChatMessageText> {
    return items.some((item) => item.trim().length > CHAT_CHECKLIST_ITEM_MAX_LENGTH)
        ? { key: 'chat.checklist.problem.item-too-long', values: { max: CHAT_CHECKLIST_ITEM_MAX_LENGTH } }
        : null;
}

/**
 * What to send for the text in "Add to the list". Its id is kept while the text is the same, so pressing Add again after
 * a lost answer adds one thing, and a new text is a new thing.
 */
export function itemToAdd(
    text: string,
    before: Nullable<NewChatChecklistItem>,
    createId: () => UUID,
): NewChatChecklistItem {
    const wanted = text.trim();

    return before !== null && before.text === wanted ? before : { id: createId(), text: wanted };
}

/** What to say when a change to a list was refused: that it is full, or anything a send is refused for. */
export function describeChecklistError(error: unknown, t: ChatTranslate): string {
    return isChatApiError(error) && error.details?.reason === ChatChecklistRefusal.FULL
        ? t('chat.checklist.problem.full', { max: CHAT_CHECKLIST_MAX_ITEMS })
        : describeError(error, t);
}
