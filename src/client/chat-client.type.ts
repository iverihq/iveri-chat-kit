import type { IsoDateTime, Maybe, UUID } from '@iveri/contracts';
import type {
    AcceptChatInvitationResponse,
    AddChatChecklistItemsRequest,
    AddChatContactRequest,
    AddChatMembersRequest,
    AnswerChatEventRequest,
    ChatAttachment,
    ChatBlock,
    ChatCall,
    ChatCallHistoryPage,
    ChatCallHistoryQuery,
    ChatCallJoin,
    ChatChecklistList,
    ChatCommonGroupList,
    ChatContact,
    ChatConversation,
    ChatConversationSummary,
    ChatCurrentCall,
    ChatEventAnswers,
    ChatEventList,
    ChatFolder,
    ChatFolders,
    ChatInboxFolder,
    ChatInboxPage,
    ChatInvitationPreview,
    ChatInviteLink,
    ChatJoinRequest,
    ChatMessage,
    ChatMessagePage,
    ChatMessageReactors,
    ChatMessageSearchHit,
    ChatPersonCard,
    ChatPollVoters,
    ChatProfile,
    ChatReminderList,
    ChatScheduledMessage,
    ChatScheduledMessages,
    ChatSharedMediaPage,
    ChatSharedMediaQuery,
    ChatMentionedMessagePage,
    ChatMentionedMessagesQuery,
    ChatStarredMessagePage,
    ChatStarredMessagesQuery,
    ChatTypingResponse,
    CreateChatFolderRequest,
    CreateChatProfileRequest,
    CreateChatReportRequest,
    DeleteChatMessagesRequest,
    CreateChatInviteLinkRequest,
    CreateGroupChatRequest,
    EditChatMessageRequest,
    ForwardChatMessageRequest,
    ForwardChatMessageResult,
    ForwardChatMessagesRequest,
    ForwardChatMessagesResult,
    MarkChatReadRequest,
    OrderChatFoldersRequest,
    ReactToChatMessageRequest,
    RegisterChatDeviceRequest,
    ScheduleChatMessageRequest,
    SendChatMessageRequest,
    SetChatContactNameRequest,
    SetChatReminderRequest,
    SetChatStatusLineRequest,
    StartChatCallRequest,
    StartDirectChatRequest,
    UpdateChatEventRequest,
    UpdateChatFolderRequest,
    UpdateChatMemberRequest,
    UpdateChatProfileRequest,
    UpdateGroupChatRequest,
    UpdateMyChatSettingsRequest,
    UpdateScheduledChatMessageRequest,
    UploadChatAttachmentFields,
    VoteChatPollRequest,
} from '@iveri/contracts/chat';

import type { ChatReachability } from './chat-reachability.js';

interface ChatClientCommonOptions {
    /**
     * `chat-api`'s base address **including** `/api/v1`, e.g. `http://localhost:3060/api/v1`. Taken
     * whole rather than built from an origin, so an app that reaches the API through a gateway with
     * another prefix needs no option for it. In cookie mode, the BFF's address for the same routes,
     * e.g. `http://localhost:3080/api/v1/chat`.
     */
    baseUrl: string;

    /** Defaults to the global `fetch`. A spec passes a stub here instead of patching the global. */
    fetch?: typeof fetch;

    /** Defaults to `new XMLHttpRequest()`. Uploads use XHR because `fetch` reports no upload progress. */
    createXhr?: () => XMLHttpRequest;
}

/** The default: the app holds the person's token and the kit presents it as `Authorization: Bearer`. */
export interface ChatBearerClientOptions extends ChatClientCommonOptions {
    transport?: 'bearer';

    /**
     * The person's current token, whoever issued it: an Iveri identity access token in Iveri's own
     * products, or the token a customer's server signed with its app secret (or minted at
     * `POST /server/tokens`). The kit never looks inside it. Read on every request, never captured, so a
     * refresh is seen.
     */
    getAccessToken: () => Maybe<string> | Promise<Maybe<string>>;

    /**
     * Called once when `chat-api` answers 401, before the request is retried a single time: the app gets a
     * fresh token however it gets them — Iveri's products from identity, a customer's app from its own
     * server. Make it **single-flight**: identity treats a refresh token presented twice as stolen, so two
     * parallel refreshes from one tab would sign the person out everywhere (`createSessionRefresh` in
     * `@iveri/react-kit` does this). Return `false` to say the session is gone and skip the retry.
     */
    onUnauthorized?: () => unknown;
}

/**
 * A browser behind a cookie BFF (`iveri-infra/docs/bff-plan.md`): the page holds no token at all. Every request
 * goes to the BFF with `credentials: 'include'` and the CSRF header `X-Iveri-Csrf: 1`, and never an
 * `Authorization` header. The BFF holds the tokens and refreshes them itself, so the kit never retries a 401: a
 * 401 from a BFF means the session is gone, and `onSessionEnded` is told. The socket always presents a ticket,
 * which the BFF obtains from `chat-api` for the signed-in person.
 */
export interface ChatCookieClientOptions extends ChatClientCommonOptions {
    transport: 'cookie';

    /** Called on every 401: the BFF has already tried to refresh, so the app signs the person out. */
    onSessionEnded?: () => unknown;
}

export type ChatClientOptions = ChatBearerClientOptions | ChatCookieClientOptions;

/**
 * What `chat-api` answers at `POST /realtime/ticket`: a short credential `chat-realtime` can verify without
 * holding any app's secret, valid until the token it was exchanged for expires. Declared here rather than
 * taken from `@iveri/contracts` so the kit keeps working with every contracts version it already peers on.
 */
export interface ChatRealtimeTicket {
    ticket: string;
    expiresAt: IsoDateTime;
}

/** A file to upload: a browser `Blob`/`File`, or React Native's `{ uri, name, type }`, which its `FormData` reads from disk. */
export type ChatUploadFile = Blob | { uri: string; name: string; type: string };

export interface ChatRequestOptions {
    signal?: AbortSignal;
}

export interface ChatSearchOptions extends ChatRequestOptions {
    /** Only this conversation: "search in this conversation". */
    conversationId?: UUID;
    /** Only what one of my folders shows. */
    folderId?: UUID;
}

export interface ChatUploadOptions extends ChatRequestOptions {
    /** Called with the fraction sent, from 0 to 1. */
    onProgress?: (fraction: number) => void;
}

export interface ListConversationsParams {
    folder?: ChatInboxFolder;
    /** Only what one of my own folders holds. A folder that is gone answers 404. */
    folderId?: Maybe<UUID>;
    cursor?: Maybe<string>;
    /** Narrows to one product's context conversations: how Ezo's Messages page lists only Ezo's. */
    product?: Maybe<string>;
    limit?: number;
}

export interface ChatContextRef {
    product: string;
    type: string;
    id: string;
}

export interface ListMessagesParams {
    beforeSeq?: number;
    afterSeq?: number;
    limit?: number;
}

export type ChatDeleteScope = 'everyone' | 'me';

/**
 * Every person route of `chat-api`, typed with `@iveri/contracts/chat`.
 *
 * An interface rather than only a factory so the gallery and the specs can stand in a client of their
 * own without patching anything. The embedding and staff routes are deliberately absent: the first is
 * called by a product's **server** with its service credential, and the second belongs to the staff
 * panel. Neither has any business in a component a person's browser runs.
 */
export interface ChatClient {
    /**
     * How this client reaches `chat-api`. `cookie` makes the realtime connection present a ticket whatever
     * `realtimeTicket` says, because the page has no token to present. Optional so a stand-in client needs none.
     */
    readonly transport?: 'bearer' | 'cookie';
    /** Whether Baasi answers now, as this client's own requests found. Optional so a stand-in client needs none. */
    readonly reachability?: ChatReachability;
    /** The person's token; always `null` in cookie mode, where the page never holds one. */
    getAccessToken(): Promise<Maybe<string>>;
    /**
     * Runs the app's `onUnauthorized` and reports whether the session survived it. In cookie mode there is nothing to
     * run here and it answers `true`: the BFF refreshes on the next request, and a session it cannot refresh comes back
     * as a 401 that ends it.
     */
    refreshAccessToken(): Promise<boolean>;
    /** Exchanges the current token for a socket ticket. Used by the realtime connection when told to. */
    createRealtimeTicket(): Promise<ChatRealtimeTicket>;

    getProfile(options?: ChatRequestOptions): Promise<ChatProfile>;
    createProfile(body: CreateChatProfileRequest): Promise<ChatProfile>;
    updateProfile(body: UpdateChatProfileRequest): Promise<ChatProfile>;
    resetInviteCode(): Promise<ChatProfile>;
    registerDevice(body: RegisterChatDeviceRequest): Promise<void>;
    removeDevice(installationId: string): Promise<void>;

    searchPeople(query: string, options?: ChatRequestOptions): Promise<ChatPersonCard[]>;
    getPerson(userId: UUID, options?: ChatRequestOptions): Promise<ChatPersonCard>;
    /** The groups we are both in, by name. Network only. */
    listCommonGroups(userId: UUID, options?: ChatRequestOptions): Promise<ChatCommonGroupList>;
    listContacts(options?: ChatRequestOptions): Promise<ChatContact[]>;
    addContact(body: AddChatContactRequest): Promise<ChatContact>;
    removeContact(userId: UUID): Promise<void>;
    /** My own name for a contact, which only I see; null gives their own name back. */
    nameContact(userId: UUID, body: SetChatContactNameRequest): Promise<ChatContact>;
    listBlocks(options?: ChatRequestOptions): Promise<ChatBlock[]>;
    block(userId: UUID): Promise<void>;
    unblock(userId: UUID): Promise<void>;
    getInvitation(code: string, options?: ChatRequestOptions): Promise<ChatInvitationPreview>;
    /** `conversationId` is null when the group lets people in one by one and I now wait. */
    acceptInvitation(code: string): Promise<AcceptChatInvitationResponse>;
    /** Takes back my asking to join a group. */
    withdrawInvitation(code: string): Promise<void>;

    listConversations(params: ListConversationsParams, options?: ChatRequestOptions): Promise<ChatInboxPage>;
    /** My folders in my order, each with what is unread in it, and the whole inbox's. Network only. */
    listFolders(options?: ChatRequestOptions): Promise<ChatFolders>;
    createFolder(body: CreateChatFolderRequest): Promise<ChatFolder>;
    renameFolder(folderId: UUID, body: UpdateChatFolderRequest): Promise<ChatFolder>;
    orderFolders(body: OrderChatFoldersRequest): Promise<ChatFolders>;
    /** The folder alone: its conversations stay where they are. */
    deleteFolder(folderId: UUID): Promise<void>;
    addToFolder(folderId: UUID, conversationId: UUID): Promise<void>;
    removeFromFolder(folderId: UUID, conversationId: UUID): Promise<void>;
    getConversationByContext(context: ChatContextRef, options?: ChatRequestOptions): Promise<ChatConversation>;
    getConversation(conversationId: UUID, options?: ChatRequestOptions): Promise<ChatConversation>;
    startDirect(body: StartDirectChatRequest): Promise<ChatConversation>;
    /** Opens my notes to myself, making them the first time. Network only. */
    openNotes(): Promise<ChatConversation>;
    createGroup(body: CreateGroupChatRequest): Promise<ChatConversation>;
    updateGroup(conversationId: UUID, body: UpdateGroupChatRequest): Promise<ChatConversation>;
    addMembers(conversationId: UUID, body: AddChatMembersRequest): Promise<ChatConversation>;
    updateMember(conversationId: UUID, userId: UUID, body: UpdateChatMemberRequest): Promise<ChatConversation>;
    removeMember(conversationId: UUID, userId: UUID): Promise<ChatConversation>;
    leave(conversationId: UUID): Promise<void>;
    resetGroupInvite(conversationId: UUID): Promise<ChatConversation>;
    /** A group's invitation links, oldest first. Owners and admins. */
    listInviteLinks(conversationId: UUID, options?: ChatRequestOptions): Promise<ChatInviteLink[]>;
    createInviteLink(conversationId: UUID, body: CreateChatInviteLinkRequest): Promise<ChatInviteLink>;
    /** Nobody comes in by it from now on. Closed already is not an error. */
    closeInviteLink(conversationId: UUID, linkId: UUID): Promise<void>;
    /** Who waits to be let into a group, longest first. Owners and admins. */
    listJoinRequests(conversationId: UUID, options?: ChatRequestOptions): Promise<ChatJoinRequest[]>;
    approveJoinRequest(conversationId: UUID, userId: UUID): Promise<ChatConversation>;
    declineJoinRequest(conversationId: UUID, userId: UUID): Promise<ChatConversation>;
    updateMySettings(conversationId: UUID, body: UpdateMyChatSettingsRequest): Promise<ChatConversationSummary>;
    accept(conversationId: UUID): Promise<ChatConversationSummary>;
    markRead(conversationId: UUID, body: MarkChatReadRequest): Promise<void>;
    /**
     * `isTyping: false` says I stopped. A start is sent with no body, which every version of `chat-api` accepts; a
     * server older than stop frames answers a stop with 400, which costs nothing.
     */
    typing(conversationId: UUID, isTyping?: boolean): Promise<ChatTypingResponse>;
    deleteConversation(conversationId: UUID): Promise<void>;

    listMessages(
        conversationId: UUID,
        params: ListMessagesParams,
        options?: ChatRequestOptions,
    ): Promise<ChatMessagePage>;
    sendMessage(conversationId: UUID, body: SendChatMessageRequest): Promise<ChatMessage>;
    editMessage(messageId: UUID, body: EditChatMessageRequest): Promise<ChatMessage>;
    deleteMessage(messageId: UUID, scope: ChatDeleteScope): Promise<void>;
    /** Several messages of one conversation, under the same rules as one: for everyone, all of them or none. */
    deleteMessages(conversationId: UUID, body: DeleteChatMessagesRequest): Promise<void>;
    react(messageId: UUID, body: ReactToChatMessageRequest): Promise<ChatMessage>;
    unreact(messageId: UUID): Promise<ChatMessage>;
    /** Who reacted to a message with what, each emoji with the people behind its count. */
    messageReactors(messageId: UUID, options?: ChatRequestOptions): Promise<ChatMessageReactors>;
    /** Stars a message for me alone; starring twice is starring once. */
    starMessage(messageId: UUID): Promise<ChatMessage>;
    unstarMessage(messageId: UUID): Promise<ChatMessage>;
    /** The messages that name me with `@`, newest first, never my own. */
    listMentionedMessages(
        query: ChatMentionedMessagesQuery,
        options?: ChatRequestOptions,
    ): Promise<ChatMentionedMessagePage>;
    /** The messages I starred, most recently starred first. */
    listStarredMessages(query: ChatStarredMessagesQuery, options?: ChatRequestOptions): Promise<ChatStarredMessagePage>;
    /** What was shared in a conversation, newest first: one kind, or everything. */
    listSharedMedia(
        conversationId: UUID,
        query: ChatSharedMediaQuery,
        options?: ChatRequestOptions,
    ): Promise<ChatSharedMediaPage>;
    /** My messages waiting to go out in a conversation, and those that could not. */
    listScheduledMessages(conversationId: UUID, options?: ChatRequestOptions): Promise<ChatScheduledMessages>;
    /** Writes a message now to go out later. The same `clientMessageId` again answers the first one. */
    scheduleMessage(conversationId: UUID, body: ScheduleChatMessageRequest): Promise<ChatScheduledMessage>;
    updateScheduledMessage(
        scheduledMessageId: UUID,
        body: UpdateScheduledChatMessageRequest,
    ): Promise<ChatScheduledMessage>;
    cancelScheduledMessage(scheduledMessageId: UUID): Promise<void>;
    /** Sends it now, as an ordinary message. */
    sendScheduledNow(scheduledMessageId: UUID): Promise<ChatMessage>;
    /** Pins a message at the top of its conversation: a group's owners and admins, anybody who may send elsewhere. */
    pinMessage(messageId: UUID): Promise<ChatMessage>;
    unpinMessage(messageId: UUID): Promise<ChatMessage>;
    /** Into up to five one-to-one or group conversations; each target answers its message or a refusal. */
    forwardMessage(messageId: UUID, body: ForwardChatMessageRequest): Promise<ForwardChatMessageResult>;
    /** Several messages of one conversation into this one, in the order they were said: all of them or none. */
    forwardMessages(conversationId: UUID, body: ForwardChatMessagesRequest): Promise<ForwardChatMessagesResult>;
    /** Says I listened to somebody's voice note. Saying it again changes nothing. */
    hearVoiceNote(messageId: UUID): Promise<ChatMessage>;
    /** Replaces my vote in a poll; an empty list takes it back. */
    votePoll(messageId: UUID, body: VoteChatPollRequest): Promise<ChatMessage>;
    /** Its author, or a group's owners and admins. */
    closePoll(messageId: UUID): Promise<ChatMessage>;
    /** Who chose what, for a poll that is not anonymous. */
    pollVoters(messageId: UUID, options?: ChatRequestOptions): Promise<ChatPollVoters>;
    /** Its author, until it starts. A new time or place tells everybody who said going or maybe. */
    updateEvent(messageId: UUID, body: UpdateChatEventRequest): Promise<ChatMessage>;
    /** For good: its author, or a group's owners and admins, until it starts. */
    cancelEvent(messageId: UUID): Promise<ChatMessage>;
    answerEvent(messageId: UUID, body: AnswerChatEventRequest): Promise<ChatMessage>;
    listEventAnswers(messageId: UUID, options?: ChatRequestOptions): Promise<ChatEventAnswers>;
    /** A group's events still to come, soonest first, called-off ones included. */
    listEvents(conversationId: UUID, options?: ChatRequestOptions): Promise<ChatEventList>;
    /** Mine across every group, without the ones I said no to or that were called off. */
    listMyEvents(options?: ChatRequestOptions): Promise<ChatEventList>;
    /** To the end of a shared list. An id the list already has adds nothing, so a retry is safe. */
    addChecklistItems(messageId: UUID, body: AddChatChecklistItemsRequest): Promise<ChatMessage>;
    tickChecklistItem(messageId: UUID, itemId: UUID): Promise<ChatMessage>;
    untickChecklistItem(messageId: UUID, itemId: UUID): Promise<ChatMessage>;
    /** Whoever added it, the list's author, and a group's owners and admins (`item.canRemove`). */
    removeChecklistItem(messageId: UUID, itemId: UUID): Promise<ChatMessage>;
    /** A conversation's shared lists, newest first. */
    listChecklists(conversationId: UUID, options?: ChatRequestOptions): Promise<ChatChecklistList>;
    /** Reminds me, and nobody else, about a message. One for a message: setting it again moves it. */
    setReminder(messageId: UUID, body: SetChatReminderRequest): Promise<ChatMessage>;
    removeReminder(messageId: UUID): Promise<ChatMessage>;
    /** Mine: those whose time has come first, then the soonest. */
    listReminders(options?: ChatRequestOptions): Promise<ChatReminderList>;
    setStatusLine(body: SetChatStatusLineRequest): Promise<ChatProfile>;
    clearStatusLine(): Promise<ChatProfile>;
    searchMessages(query: string, options?: ChatSearchOptions): Promise<ChatMessageSearchHit[]>;

    uploadAttachment(
        file: ChatUploadFile,
        fields: UploadChatAttachmentFields,
        options?: ChatUploadOptions,
    ): Promise<ChatAttachment>;

    report(body: CreateChatReportRequest): Promise<void>;

    /** Rings the other person of a conversation of two. Join it next with `joinCall`. */
    startCall(conversationId: UUID, body: StartChatCallRequest): Promise<ChatCall>;
    getCall(callId: UUID, options?: ChatRequestOptions): Promise<ChatCall>;
    getCurrentCall(conversationId: UUID, options?: ChatRequestOptions): Promise<ChatCurrentCall>;
    /** The calls ringing for me now, which is what is polled while the socket is down. */
    listIncomingCalls(options?: ChatRequestOptions): Promise<ChatCall[]>;
    /** My calls in every conversation, newest first. */
    listCallHistory(query: ChatCallHistoryQuery, options?: ChatRequestOptions): Promise<ChatCallHistoryPage>;
    /** Answers a ringing call with what connects to it. */
    acceptCall(callId: UUID): Promise<ChatCallJoin>;
    /** A fresh token for a call I am in: the caller connecting, or anybody reconnecting. */
    joinCall(callId: UUID): Promise<ChatCallJoin>;
    declineCall(callId: UUID): Promise<ChatCall>;
    /** Hangs up: cancels before an answer, ends it for both after. */
    endCall(callId: UUID): Promise<ChatCall>;
}
