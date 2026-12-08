import type { Nullable } from '@iveri/contracts';
import type { ChatConversationSummary } from '@iveri/contracts/chat';

/**
 * The draft to name on an inbox row, on one line, or null when there is none to name: nothing kept, a request (I
 * cannot reply to one yet), or the conversation open beside the inbox, where it is in the field already.
 */
export function inboxDraftText(
    conversation: Pick<ChatConversationSummary, 'draft' | 'isRequest'>,
    options: { isOpen?: boolean } = {},
): Nullable<string> {
    if (options.isOpen === true || conversation.isRequest || conversation.draft == null) return null;
    const text = conversation.draft.text.replace(/\s+/gu, ' ').trim();

    return text.length === 0 ? null : text;
}
