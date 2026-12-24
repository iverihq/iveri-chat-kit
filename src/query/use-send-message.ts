import type { Maybe, Nullable, UUID } from '@iveri/contracts';
import type { ChatAttachment, ChatMention, ChatMessage, ChatReplyPreview } from '@iveri/contracts/chat';
import { useCallback } from 'react';

import { createClientMessageId } from '../client/index.js';
import { useChatContext } from '../provider/index.js';
import { mentionsInText, type ChatPendingMessage, type ChatPendingUpload } from '../util/index.js';

import { NO_ID } from './query-keys.js';

export interface SendChatMessageInput {
    body?: Nullable<string>;
    replyTo?: Nullable<ChatReplyPreview>;
    /** What it carries: uploaded already, or with the file itself in `uploads`. */
    attachments?: ChatAttachment[];
    /** The files behind `attachments`, for those not uploaded yet or that may have to be again. See `localAttachment`. */
    uploads?: ChatPendingUpload[];
    /** The people the text names with `@`; only those whose `@Name` is still in the text are sent. */
    mentions?: ChatMention[];
}

export interface ChatSendActions {
    /** Shows the message at once as sending, then confirms it. Resolves with the confirmed message, or null if it failed or waits. */
    send: (input: SendChatMessageInput) => Promise<Nullable<ChatMessage>>;
    /** Sends a failed or a waiting message again **with the same `clientMessageId`**, so the server cannot store it twice. */
    retry: (clientMessageId: UUID) => Promise<Nullable<ChatMessage>>;
    /** Takes a failed or a waiting message off the screen. */
    discard: (clientMessageId: UUID) => void;
}

/**
 * Sending, optimistically.
 *
 * The message appears the moment it is sent, keyed by a `clientMessageId` chosen here, and reads
 * "sending" until `chat-api` answers. A failure leaves it on screen as "not sent" with a retry that
 * presents the **same** id: when the first attempt actually reached the server and only its answer was
 * lost, the retry returns that first message (200 instead of 201) instead of sending it twice.
 *
 * With `allowOfflineSending`, one that could not get through reads "waiting" instead and goes by itself: see
 * `ChatSendQueue`, which does the sending.
 */
export function useSendMessage(conversationId: Maybe<UUID>): ChatSendActions {
    const { pending, sendQueue } = useChatContext();
    const id = conversationId ?? NO_ID;

    const send = useCallback(
        async (input: SendChatMessageInput): Promise<Nullable<ChatMessage>> => {
            const body = input.body?.trim() ?? '';
            const attachments = input.attachments ?? [];
            if (id === NO_ID || (body.length === 0 && attachments.length === 0)) return null;

            const entry: ChatPendingMessage = {
                clientMessageId: createClientMessageId(),
                conversationId: id,
                body: body.length > 0 ? body : null,
                replyTo: input.replyTo ?? null,
                attachments,
                uploads: input.uploads ?? [],
                mentions: body.length === 0 ? [] : mentionsInText(body, input.mentions ?? []),
                status: 'sending',
                error: null,
                createdAt: new Date().toISOString(),
            };

            return sendQueue.submit(entry);
        },
        [id, sendQueue],
    );

    const retry = useCallback(
        async (clientMessageId: UUID): Promise<Nullable<ChatMessage>> => {
            const entry = pending.find(id, clientMessageId);

            return entry === undefined ? null : sendQueue.retry(entry);
        },
        [id, pending, sendQueue],
    );

    const discard = useCallback(
        (clientMessageId: UUID): void => {
            pending.remove(id, clientMessageId);
        },
        [id, pending],
    );

    return { send, retry, discard };
}
