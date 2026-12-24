import type { IsoDateTime, Nullable, UUID } from '@iveri/contracts';
import type {
    ChatAttachment,
    ChatMention,
    ChatMessage,
    ChatReplyPreview,
    UploadChatAttachmentFields,
} from '@iveri/contracts/chat';

import type { ChatApiError, ChatUploadFile } from '../client/index.js';

/**
 * Where a message the person sent stands before `chat-api` has answered for it. `waiting` goes out by itself once the
 * connection is back (`ChatProviderProps.allowOfflineSending`); `failed` needs the person.
 */
export type ChatPendingStatus = 'sending' | 'waiting' | 'failed';

/**
 * The photo, file or voice note itself, kept on this device behind one of a pending message's attachments until the
 * message has gone, so that it can be uploaded when there is a connection, or again.
 */
export interface ChatPendingUpload {
    /** The attachment on screen it belongs to. */
    attachmentId: string;
    file: ChatUploadFile;
    fields: UploadChatAttachmentFields;
    /** What `chat-api` called it once it was there; null while it has not been uploaded. */
    uploadedId: Nullable<UUID>;
    /** When that was, in milliseconds: an upload no message names is swept after a day. */
    uploadedAt: Nullable<number>;
    /** How often it did not get through, though Baasi had answered just before. */
    failures: number;
}

/**
 * A message on screen that `chat-api` has not confirmed yet.
 *
 * It lives apart from the server's messages so a refetch can never erase it, and it is dropped the
 * moment a server message with the same `clientMessageId` arrives, whichever of the send's response
 * or a frame-triggered catch-up brings it first.
 */
export interface ChatPendingMessage {
    clientMessageId: UUID;
    conversationId: UUID;
    body: Nullable<string>;
    replyTo: Nullable<ChatReplyPreview>;
    /** What it shows. One not uploaded yet carries this device's own address and a made-up id: see `uploads`. */
    attachments: ChatAttachment[];
    uploads: ChatPendingUpload[];
    /** Who it names with `@`, drawn as mentions while it is on its way. */
    mentions: ChatMention[];
    status: ChatPendingStatus;
    error: Nullable<ChatApiError>;
    createdAt: IsoDateTime;
}

/** The names `chat-api` knows a message's attachments by, once every one of them is there. */
export function uploadedAttachmentIds(pending: ChatPendingMessage): UUID[] {
    return pending.attachments.map(
        ({ id }) => pending.uploads.find((upload) => upload.attachmentId === id)?.uploadedId ?? id,
    );
}

/** One row of a thread: a confirmed message or one still on its way. */
export type ChatThreadItem =
    | { type: 'message'; key: string; message: ChatMessage }
    | { type: 'pending'; key: string; pending: ChatPendingMessage };

export function messageItem(message: ChatMessage): ChatThreadItem {
    return { type: 'message', key: message.id, message };
}

export function pendingItem(pending: ChatPendingMessage): ChatThreadItem {
    return { type: 'pending', key: `pending:${pending.clientMessageId}`, pending };
}

/** When an item was sent, as the person sees it: a pending one counts from when they pressed send. */
export function itemSentAt(item: ChatThreadItem): IsoDateTime {
    return item.type === 'message' ? item.message.sentAt : item.pending.createdAt;
}

/** Who sent it; `null` for a system notice. A pending message is always the reader's own. */
export function itemSenderId(item: ChatThreadItem, myUserId: Nullable<UUID>): Nullable<UUID> {
    if (item.type === 'pending') return myUserId;

    return item.message.sender?.userId ?? null;
}

export function itemIsOwn(item: ChatThreadItem): boolean {
    return item.type === 'pending' || item.message.isOwn;
}

export function itemIsSystem(item: ChatThreadItem): boolean {
    return item.type === 'message' && item.message.systemKey !== null;
}
