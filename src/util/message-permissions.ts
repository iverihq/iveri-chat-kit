import {
    CHAT_DELETE_WINDOW_HOURS,
    CHAT_EDIT_WINDOW_HOURS,
    ChatConversationKind,
    ChatMessageKind,
    ChatParticipantRole,
    ChatRefusal,
} from '@iveri/contracts/chat';
import type { ChatConversation, ChatMessage } from '@iveri/contracts/chat';

const HOUR_MS = 3_600_000;

function within(message: ChatMessage, hours: number, now: Date): boolean {
    return now.getTime() - new Date(message.sentAt).getTime() <= hours * HOUR_MS;
}

/**
 * What a person may do to one message, decided the way `chat-api` decides it, so the kit never offers
 * an action the server will refuse. The server still decides: these only choose which buttons to draw,
 * and a refusal that slips through (a clock that is off) is shown like any other.
 */
export interface ChatMessagePermissions {
    canReply: boolean;
    canReact: boolean;
    canCopy: boolean;
    /** Author only, text only, within `CHAT_EDIT_WINDOW_HOURS`. */
    canEdit: boolean;
    /** The author within `CHAT_DELETE_WINDOW_HOURS`, or a group's owner or admin at any time. */
    canDeleteForEveryone: boolean;
    canDeleteForMe: boolean;
    /** Never one's own message, never a notice. */
    canReport: boolean;
    /** A group's owners and admins, anybody who may send elsewhere (`canPinMessages`); never a notice. */
    canPin: boolean;
    /**
     * Something somebody wrote (never a notice or a poll), in a one-to-one or group conversation people made: a
     * product's conversation is the product's. `chat-api` refuses the rest with `not-in-this-conversation`.
     */
    canForward: boolean;
    /** Anything somebody wrote that is not deleted: a star is mine alone and needs no right to send. */
    canStar: boolean;
}

/** The kinds a forward carries. A poll's votes belong to its group, so it never travels. */
const FORWARDABLE_KINDS: ReadonlySet<ChatMessageKind> = new Set([
    ChatMessageKind.TEXT,
    ChatMessageKind.PHOTO,
    ChatMessageKind.FILE,
    ChatMessageKind.VOICE,
]);

/** Whether a conversation is one a message may be forwarded from or into. */
export function isForwardable(conversation: Pick<ChatConversation, 'kind'>): boolean {
    return conversation.kind === ChatConversationKind.DIRECT || conversation.kind === ChatConversationKind.GROUP;
}

export function messagePermissions(
    message: ChatMessage,
    conversation: Pick<ChatConversation, 'kind' | 'myRole' | 'canSend'> &
        Partial<Pick<ChatConversation, 'refusal' | 'canPinMessages'>>,
    now: Date,
): ChatMessagePermissions {
    const isSystem = message.systemKey !== null;
    const isLive = !message.isDeleted && !isSystem;
    const hasText = message.body !== null && message.body.length > 0;
    const moderatesGroup =
        conversation.kind === ChatConversationKind.GROUP &&
        (conversation.myRole === ChatParticipantRole.OWNER || conversation.myRole === ChatParticipantRole.ADMIN);

    return {
        canReply: isLive && conversation.canSend,
        // A group only its admins write in still takes everybody's reactions.
        canReact: isLive && (conversation.canSend || conversation.refusal === ChatRefusal.ADMINS_ONLY),
        canCopy: isLive && hasText && message.kind !== ChatMessageKind.POLL,
        canEdit:
            isLive &&
            message.isOwn &&
            hasText &&
            message.kind === ChatMessageKind.TEXT &&
            within(message, CHAT_EDIT_WINDOW_HOURS, now),
        canDeleteForEveryone:
            isLive && ((message.isOwn && within(message, CHAT_DELETE_WINDOW_HOURS, now)) || moderatesGroup),
        canDeleteForMe: !isSystem,
        canReport: isLive && !message.isOwn,
        canPin: isLive && conversation.canPinMessages === true,
        canForward: isLive && FORWARDABLE_KINDS.has(message.kind) && isForwardable(conversation),
        canStar: isLive,
    };
}
