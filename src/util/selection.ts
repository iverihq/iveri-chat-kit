import type { UUID } from '@iveri/contracts';
import { CHAT_SELECTED_MESSAGES, ChatMessageKind } from '@iveri/contracts/chat';
import type { ChatMessage } from '@iveri/contracts/chat';

import { messagePermissions } from './message-permissions.js';

/** What may be done to everything selected at once: only what may be done to each of them. */
export interface ChatSelectionPermissions {
    /** Something selected has words to copy. Photos and voice notes among them are passed over. */
    canCopy: boolean;
    canForward: boolean;
    canDeleteForEveryone: boolean;
    canDeleteForMe: boolean;
}

/** A message somebody wrote and nobody deleted. A notice is nobody's, and what is deleted has nothing left to act on. */
export function isSelectable(message: Pick<ChatMessage, 'systemKey' | 'isDeleted'>): boolean {
    return message.systemKey === null && !message.isDeleted;
}

/** Adds a message to the selection or takes it out. A full selection takes no more. */
export function toggleSelected(selection: readonly UUID[], messageId: UUID): UUID[] {
    if (selection.includes(messageId)) return selection.filter((id) => id !== messageId);
    if (selection.length >= CHAT_SELECTED_MESSAGES) return [...selection];

    return [...selection, messageId];
}

/**
 * The selected messages in the order they were said. One deleted while I was choosing drops out by itself, so the
 * count and the actions are always about what is still there.
 */
export function selectedMessages(messages: readonly ChatMessage[], selection: readonly UUID[]): ChatMessage[] {
    const chosen = new Set(selection);

    return messages.filter((message) => chosen.has(message.id) && isSelectable(message));
}

export function selectionPermissions(
    selected: readonly ChatMessage[],
    conversation: Parameters<typeof messagePermissions>[1],
    now: Date,
): ChatSelectionPermissions {
    const each = selected.map((message) => messagePermissions(message, conversation, now));
    const all = (allows: (permissions: (typeof each)[number]) => boolean): boolean =>
        each.length > 0 && each.every(allows);

    return {
        canCopy: selectionText(selected).length > 0,
        canForward: all((permissions) => permissions.canForward),
        canDeleteForEveryone: all((permissions) => permissions.canDeleteForEveryone),
        canDeleteForMe: all((permissions) => permissions.canDeleteForMe),
    };
}

/**
 * The words of everything selected, one message after another, for the clipboard. A poll's question and a list's name are
 * left out: each stands for a card that cannot be copied.
 */
export function selectionText(selected: readonly ChatMessage[]): string {
    return selected

        .filter(
            (message) =>
                message.kind !== ChatMessageKind.POLL &&
                message.kind !== ChatMessageKind.CHECKLIST &&
                message.body !== null &&
                message.body.length > 0,
        )
        .map((message) => message.body)
        .join('\n');
}
