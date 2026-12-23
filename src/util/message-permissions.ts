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
    /** Author only, text only, within `CHAT_EDIT_WINDOW_HOURS`, and only where I may send now (`chat-api` asks the same). */
    canEdit: boolean;
    /**
     * The author within `CHAT_DELETE_WINDOW_HOURS`, or a group's owner or admin at any time, never in a read-only
     * conversation (`isReadOnlyConversation`): what was said there stays as it was for everybody.
     */
    canDeleteForEveryone: boolean;
    canDeleteForMe: boolean;
    /** Never one's own message, never a notice. */
    canReport: boolean;
    /** A group's owners and admins, anybody who may send elsewhere (`canPinMessages`); never a notice. */
    canPin: boolean;
    /**
     * Something somebody wrote (never a notice, a poll, an event, a list or a person passed on), in a one-to-one or group conversation people made: a
     * product's conversation is the product's. `chat-api` refuses the rest with `not-in-this-conversation`.
     */
    canForward: boolean;
    /** Anything somebody wrote that is not deleted: a star is mine alone and needs no right to send. */
    canStar: boolean;
    /** What `canStar` is, in a conversation people made: a product's own are not Baasi's to remind about. */
    canRemind: boolean;
}

/** The kinds a forward carries. A poll's votes belong to its group, so it never travels. */
const FORWARDABLE_KINDS: ReadonlySet<ChatMessageKind> = new Set([
    ChatMessageKind.TEXT,
    ChatMessageKind.PHOTO,
    ChatMessageKind.FILE,
    ChatMessageKind.VOICE,
]);

/** What only names itself in words: its votes, its items or its person are the message, and do not copy. */
const UNCOPIED_KINDS: ReadonlySet<ChatMessageKind> = new Set([
    ChatMessageKind.POLL,
    ChatMessageKind.CHECKLIST,
    ChatMessageKind.CONTACT,
]);

/**
 * The refusals that make a conversation read-only to me: its product closed it, its writing window passed, I left it,
 * or my account is suspended. A block, a request still waiting or a group only its admins write in only pause sending,
 * and leave my own words mine to take back. The same set as `chat-api`'s `isReadOnlyRefusal`.
 */
const READ_ONLY_REFUSALS: ReadonlySet<ChatRefusal> = new Set([
    ChatRefusal.SUSPENDED,
    ChatRefusal.NOT_A_PARTICIPANT,
    ChatRefusal.CLOSED,
    ChatRefusal.NOT_WRITABLE,
]);

/** Whether nothing I wrote here may change for everybody any more. A `chat-api` that sends no `refusal` reads as not. */
export function isReadOnlyConversation(conversation: Partial<Pick<ChatConversation, 'refusal'>>): boolean {
    return (
        conversation.refusal !== undefined &&
        conversation.refusal !== null &&
        READ_ONLY_REFUSALS.has(conversation.refusal)
    );
}

/** Whether people made a conversation themselves: a message is forwarded only from and into one, and only it holds lists. */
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
    const isReadOnly = isReadOnlyConversation(conversation);
    const hasText = message.body !== null && message.body.length > 0;
    const moderatesGroup =
        conversation.kind === ChatConversationKind.GROUP &&
        (conversation.myRole === ChatParticipantRole.OWNER || conversation.myRole === ChatParticipantRole.ADMIN);

    return {
        canReply: isLive && conversation.canSend,
        // A group only its admins write in still takes everybody's reactions.
        canReact: isLive && (conversation.canSend || conversation.refusal === ChatRefusal.ADMINS_ONLY),
        canCopy: isLive && hasText && !UNCOPIED_KINDS.has(message.kind),
        canEdit:
            isLive &&
            message.isOwn &&
            hasText &&
            message.kind === ChatMessageKind.TEXT &&
            conversation.canSend &&
            within(message, CHAT_EDIT_WINDOW_HOURS, now),
        canDeleteForEveryone:
            isLive &&
            !isReadOnly &&
            ((message.isOwn && within(message, CHAT_DELETE_WINDOW_HOURS, now)) || moderatesGroup),
        canDeleteForMe: !isSystem,
        canReport: isLive && !message.isOwn,
        canPin: isLive && conversation.canPinMessages === true,
        canForward: isLive && FORWARDABLE_KINDS.has(message.kind) && isForwardable(conversation),
        canStar: isLive,
        canRemind: isLive && isForwardable(conversation),
    };
}
