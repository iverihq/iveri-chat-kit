import type { Maybe, UUID } from '@iveri/contracts';
import { ChatRealtimeEvent } from '@iveri/contracts/chat';
import type { ChatConversation, ChatRealtimeFrame } from '@iveri/contracts/chat';
import type { QueryClient } from '@tanstack/react-query';

import { invalidateInboxes } from '../query/cache.js';
import { chatQueryKeys } from '../query/query-keys.js';

import type { ChatTypingStore } from './typing-store.js';

export interface FrameHandlerContext {
    queryClient: QueryClient;
    typing: ChatTypingStore;
}

/** Refetches everything that shows one conversation: its messages, its detail, what is shared or scheduled in it. */
async function invalidateConversation(queryClient: QueryClient, conversationId: UUID): Promise<void> {
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: chatQueryKeys.messages(conversationId) }),
        queryClient.invalidateQueries({ queryKey: chatQueryKeys.conversation(conversationId) }),
        queryClient.invalidateQueries({ queryKey: chatQueryKeys.scheduled(conversationId) }),
        queryClient.invalidateQueries({ queryKey: chatQueryKeys.joinRequests(conversationId) }),
        queryClient.invalidateQueries({ queryKey: chatQueryKeys.sharedMediaAll(conversationId) }),
        queryClient.invalidateQueries({ queryKey: chatQueryKeys.eventsAll() }),
        queryClient.invalidateQueries({ queryKey: chatQueryKeys.eventAnswersAll() }),
        queryClient.invalidateQueries({ queryKey: chatQueryKeys.checklists(conversationId) }),
        queryClient.invalidateQueries({ queryKey: chatQueryKeys.reminders() }),
        queryClient.invalidateQueries({
            queryKey: [chatQueryKeys.all[0], 'conversation-by-context'],
            predicate: (query) => (query.state.data as Maybe<ChatConversation>)?.id === conversationId,
        }),
    ]);
}

/**
 * Applies one socket frame to the cache by invalidating **exactly what it names**.
 *
 * A frame carries identifiers and never content (the messenger plan, "Realtime"): `chat-api` is the
 * only thing that knows what this reader may see after a block, a deletion or a moderator's decision,
 * so a frame only says where to look again. That is also why a dropped or duplicated frame is harmless.
 *
 * - `conversation.updated` → that conversation's messages (the window fetches what is after the newest
 *   `seq` it holds and re-reads its tail, which is where an edit or a reaction lands), its detail
 *   (another participant's read state moves the ticks), and every inbox with what my folders count as unread.
 * - `inbox.updated` → every inbox and my reminders, and the conversation's detail when one is named (my read state,
 *   moved by another of my devices; a scheduled message of mine added, changed or refused at its time). With none
 *   named, every conversation's detail and my contacts too: another device of mine may have named one of them, or
 *   changed my folders.
 * - `call.updated` → every call query: the call, a conversation's current call, what is ringing for me.
 * - `conversation.typing` → the typing line: a start adds the person, a stop (`isTyping: false`) drops them. My own devices' frames are stored too and filtered where
 *   the line is read (`useTypingPeople`), which is the one place that knows who "me" is right now.
 */
export async function applyRealtimeFrame(frame: ChatRealtimeFrame, context: FrameHandlerContext): Promise<void> {
    const { queryClient } = context;

    switch (frame.event) {
        case ChatRealtimeEvent.CONVERSATION_UPDATED: {
            const work: Promise<void>[] = [invalidateInboxes(queryClient)];
            if (frame.conversationId !== null) work.push(invalidateConversation(queryClient, frame.conversationId));
            await Promise.all(work);

            return;
        }
        case ChatRealtimeEvent.INBOX_UPDATED: {
            // A reminder's time came, or another device of mine set one or was done with one.
            const work: Promise<void>[] = [
                invalidateInboxes(queryClient),
                queryClient.invalidateQueries({ queryKey: chatQueryKeys.reminders() }),
            ];
            if (frame.conversationId !== null) {
                work.push(
                    queryClient.invalidateQueries({ queryKey: chatQueryKeys.conversation(frame.conversationId) }),
                    queryClient.invalidateQueries({ queryKey: chatQueryKeys.scheduled(frame.conversationId) }),
                    queryClient.invalidateQueries({ queryKey: chatQueryKeys.joinRequests(frame.conversationId) }),
                );
            } else {
                // Nothing named: how I see people may have changed, such as my own name for a contact.
                work.push(
                    queryClient.invalidateQueries({ queryKey: chatQueryKeys.conversations() }),
                    queryClient.invalidateQueries({ queryKey: chatQueryKeys.contacts() }),
                );
            }
            await Promise.all(work);

            return;
        }
        case ChatRealtimeEvent.CALL_UPDATED: {
            // Every call query: the one named, the conversation's current call and what is ringing for me.
            await queryClient.invalidateQueries({ queryKey: chatQueryKeys.calls() });

            return;
        }
        case ChatRealtimeEvent.CONVERSATION_TYPING: {
            if (frame.conversationId === null || frame.userId === null) return;
            // Absent means started: a server older than stop frames sends none.
            if (frame.isTyping === false) context.typing.remove(frame.conversationId, frame.userId);
            else context.typing.add(frame.conversationId, frame.userId);

            return;
        }
    }
}

/** After a (re)connect: everything a missed frame could have changed is looked at again. */
export async function recoverAfterConnect(queryClient: QueryClient): Promise<void> {
    await Promise.all([
        invalidateInboxes(queryClient),
        queryClient.invalidateQueries({ queryKey: [chatQueryKeys.all[0], 'messages'] }),
        queryClient.invalidateQueries({ queryKey: chatQueryKeys.conversations() }),
        queryClient.invalidateQueries({ queryKey: chatQueryKeys.calls() }),
        queryClient.invalidateQueries({ queryKey: [chatQueryKeys.all[0], 'scheduled'] }),
        queryClient.invalidateQueries({ queryKey: chatQueryKeys.joinRequestsAll() }),
        queryClient.invalidateQueries({ queryKey: [chatQueryKeys.all[0], 'shared-media'] }),
        queryClient.invalidateQueries({ queryKey: chatQueryKeys.eventsAll() }),
        queryClient.invalidateQueries({ queryKey: chatQueryKeys.eventAnswersAll() }),
        queryClient.invalidateQueries({ queryKey: chatQueryKeys.checklistsAll() }),
        queryClient.invalidateQueries({ queryKey: chatQueryKeys.reminders() }),
    ]);
}
