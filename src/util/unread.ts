import type { ChatConversationSummary } from '@iveri/contracts/chat';

type UnreadContext = Pick<ChatConversationSummary, 'unreadCount' | 'isMarkedUnread'>;

/**
 * Whether a conversation reads as unread in the inbox: it has messages I have not read, or I marked it
 * unread myself to come back to it. The mark is mine alone and goes away when I open, read or reply.
 */
export function isConversationUnread(conversation: UnreadContext): boolean {
    return conversation.unreadCount > 0 || conversation.isMarkedUnread === true;
}

/** Whether to draw the "marked unread" dot: a mark with no unread messages behind it, where no count shows. */
export function isOnlyMarkedUnread(conversation: UnreadContext): boolean {
    return conversation.unreadCount === 0 && conversation.isMarkedUnread === true;
}
