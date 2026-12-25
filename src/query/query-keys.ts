import type { Maybe, UUID } from '@iveri/contracts';
import type { ChatAttachmentKind, ChatInboxFolder } from '@iveri/contracts/chat';

import type { ChatContextRef } from '../client/index.js';

const ROOT = 'iveri-chat';

/**
 * The nil UUID, standing in for "no conversation yet" so a hook can be called unconditionally (the rules
 * of hooks) while its query stays disabled. Never sent: every query using it is `enabled: false`.
 */
export const NO_ID = '00000000-0000-0000-0000-000000000000' as UUID;

/**
 * Every query key the kit uses, under one root so an app can clear the kit's whole cache on sign-out
 * with `queryClient.removeQueries({ queryKey: chatQueryKeys.all })` and touch nothing of its own.
 */
export const chatQueryKeys = {
    all: [ROOT] as const,
    profile: () => [ROOT, 'profile'] as const,
    inboxes: () => [ROOT, 'inbox'] as const,
    inbox: (folder: ChatInboxFolder, product: Maybe<string>, folderId?: Maybe<UUID>) =>
        [ROOT, 'inbox', folder, product ?? null, folderId ?? null] as const,
    /** The conversations a search looks through by name; asked for once, never polled. */
    inboxNames: (folder: ChatInboxFolder, product: Maybe<string>, folderId?: Maybe<UUID>) =>
        [ROOT, 'inbox-names', folder, product ?? null, folderId ?? null] as const,
    /** My own folders with what is unread in each. */
    folders: () => [ROOT, 'folders'] as const,
    conversations: () => [ROOT, 'conversation'] as const,
    conversation: (conversationId: UUID) => [ROOT, 'conversation', conversationId] as const,
    /** Under the group's own key, so whatever has the group read again has its links read again too. */
    inviteLinks: (conversationId: UUID) => [ROOT, 'conversation', conversationId, 'invite-links'] as const,
    conversationByContext: (context: ChatContextRef) =>
        [ROOT, 'conversation-by-context', context.product, context.type, context.id] as const,
    /** Every held window, for a change that reaches into all of them. */
    messagesAll: () => [ROOT, 'messages'] as const,
    messages: (conversationId: UUID) => [ROOT, 'messages', conversationId] as const,
    people: (query: string) => [ROOT, 'people', query] as const,
    person: (userId: UUID) => [ROOT, 'person', userId] as const,
    commonGroups: (userId: UUID) => [ROOT, 'person', userId, 'groups'] as const,
    contacts: () => [ROOT, 'contacts'] as const,
    blocks: () => [ROOT, 'blocks'] as const,
    invitation: (code: string) => [ROOT, 'invitation', code] as const,
    messageSearch: (query: string, folderId?: Maybe<UUID>) =>
        [ROOT, 'message-search', query, folderId ?? null] as const,
    conversationSearch: (conversationId: UUID, query: string) =>
        [ROOT, 'conversation-search', conversationId, query] as const,
    calls: () => [ROOT, 'call'] as const,
    call: (callId: UUID) => [ROOT, 'call', callId] as const,
    currentCall: (conversationId: UUID) => [ROOT, 'call', 'current', conversationId] as const,
    incomingCalls: () => [ROOT, 'call', 'incoming'] as const,
    callHistory: (missedOnly: boolean) => [ROOT, 'call', 'history', missedOnly] as const,
    pollVoters: (messageId: UUID) => [ROOT, 'poll-voters', messageId] as const,
    /** Every list of events, one group's and mine, for invalidating them all at once. */
    eventsAll: () => [ROOT, 'events'] as const,
    events: (conversationId: UUID) => [ROOT, 'events', conversationId] as const,
    myEvents: () => [ROOT, 'events', 'mine'] as const,
    checklistsAll: () => [ROOT, 'checklists'] as const,
    checklists: (conversationId: UUID) => [ROOT, 'checklists', conversationId] as const,
    reminders: () => [ROOT, 'reminders'] as const,
    eventAnswersAll: () => [ROOT, 'event-answers'] as const,
    eventAnswers: (messageId: UUID) => [ROOT, 'event-answers', messageId] as const,
    reactors: (messageId: UUID) => [ROOT, 'reactors', messageId] as const,
    /** Every product's list of messages that name me, for invalidating them all at once. */
    mentionsAll: () => [ROOT, 'mentions'] as const,
    mentions: (product: Maybe<string>) => [ROOT, 'mentions', product ?? null] as const,
    /** The ones in an open conversation, after where I had read when it was opened. */
    mentionsAfter: (conversationId: UUID, seq: number) => [ROOT, 'mentions-after', conversationId, seq] as const,
    /** Every product's starred list, for invalidating them all at once. */
    starredAll: () => [ROOT, 'starred'] as const,
    /** Every kind shared in one conversation, for invalidating them all at once. */
    sharedMediaAll: (conversationId: UUID) => [ROOT, 'shared-media', conversationId] as const,
    sharedMedia: (conversationId: UUID, kind: ChatAttachmentKind) =>
        [ROOT, 'shared-media', conversationId, kind] as const,
    scheduled: (conversationId: UUID) => [ROOT, 'scheduled', conversationId] as const,
    /** Every group's waiting list, for invalidating them all at once. */
    joinRequestsAll: () => [ROOT, 'join-requests'] as const,
    joinRequests: (conversationId: UUID) => [ROOT, 'join-requests', conversationId] as const,
    starred: (product: Maybe<string>) => [ROOT, 'starred', product ?? null] as const,
};
