import type { Maybe, UUID } from '@iveri/contracts';
import type { ChatAttachment, ChatMessage, ChatProfile } from '@iveri/contracts/chat';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';

import type { ChatApiError, ChatClient } from '../client/index.js';
import { createChatTranslator, type ChatMessages, type ChatTranslate } from '../i18n/index.js';
import { invalidateInboxes, updateWindow } from '../query/cache.js';
import { chatQueryKeys } from '../query/query-keys.js';
import {
    applyRealtimeFrame,
    ChatRealtimeConnection,
    ChatTypingStore,
    recoverAfterConnect,
    type ChatSocketFactory,
} from '../realtime/index.js';
import type { ChatTheme } from '../theme/index.js';
import { uploadedAttachmentIds, upsertMessage } from '../util/index.js';

import { ChatContext, type ChatContextValue } from './chat-context.js';
import { ChatPendingStore } from './pending-store.js';
import { ChatSendQueue } from './send-queue.js';
import { useOfflineSending } from './use-offline-sending.js';
import { ChatVoiceStore, type ChatVoiceSpeedStorage } from './voice-store.js';

export interface ChatProviderProps {
    client: ChatClient;
    /**
     * `chat-realtime`'s origin, e.g. `http://localhost:3061`. **Optional**: without it the kit polls
     * (an open conversation every 5 s, the inbox every 15 s), and every screen still works.
     */
    realtimeUrl?: Maybe<string>;
    /**
     * Fetch a socket ticket from `chat-api` before every socket connection, and present it instead of the
     * token. **Off by default.** A customer's app turns it on, because its users' tokens are signed with
     * an app secret `chat-realtime` does not hold; Iveri's products present identity tokens and leave it off.
     */
    realtimeTicket?: boolean;
    locale: string;
    timeZone?: string;
    /**
     * The app's own `t`, bound to its locale, for an app that has pulled the `chat-kit` namespace into its own
     * catalogue, as Iveri's products do. Given, it is used for every word and `messages` is not read.
     * **Optional**: left out, the kit formats the words it carries in English, Russian and Georgian.
     */
    translate?: ChatTranslate;
    /**
     * Words read before the kit's own when no `translate` is given, by locale and key, as ICU patterns:
     * another wording for any `chat.*` key, a language the kit does not carry, and the keys of the app's own
     * notices posted through `POST /server/conversations/:id/notices`, which the kit cannot know.
     */
    messages?: ChatMessages;
    /**
     * The signed-in person's id as `chat-api` knows it: what `GET /me` answers as `userId`. Iveri's products
     * pass their identity user id, which is the same thing. **Optional**: left out, the kit reads it from
     * `GET /me`, which is what a customer's app does, since its user's id in Baasi is derived from the
     * app's own user id and the app need not compute it.
     */
    currentUserId?: Maybe<UUID>;
    /**
     * A brand to draw in, for a customer whose chat should look like its own product. Only the keys given
     * change anything: on the web they become `--baasi-*` custom properties the components read before the
     * app's own tokens, on React Native they replace the matching colours. Left out, today's look.
     */
    theme?: Partial<ChatTheme>;
    /**
     * Offers "Star" in a message's menu, a star on starred messages and the starred list in the inbox
     * (`chat-api`'s `PUT`/`DELETE /messages/:id/star` and `GET /me/starred`). Off by default: an app behind a BFF
     * turns it on once the BFF relays those routes.
     */
    allowStars?: boolean;
    /**
     * Offers "See who reacted" on a message with reactions (`GET /messages/:id/reactions`). Off by default, for the
     * same reason as `allowStars`.
     */
    showWhoReacted?: boolean;
    /**
     * Offers the photos, voice notes and files shared in a conversation, in its details
     * (`GET /conversations/:id/media`). Off by default, for the same reason as `allowStars`; the details also need the
     * app's `onOpenMessage`, since each one opens its conversation at the message it came in.
     */
    allowSharedMedia?: boolean;
    /**
     * Offers "Send later" beside Send, and the list of what waits over the composer (`/conversations/:id/scheduled-messages`
     * and `/scheduled-messages/:id`). Off by default, for the same reason as `allowStars`.
     */
    allowScheduledMessages?: boolean;
    /**
     * Offers a Baasi group's owners and admins "approve who joins by the link", the people waiting and the line over the
     * thread that says so (`/conversations/:id/join-requests`). Off by default, for the same reason as `allowStars`. An
     * app that turns it on also handles a null `conversationId` from `useAcceptInvitation`: the person now waits.
     */
    allowJoinApproval?: boolean;
    /**
     * Offers "Select" in a message's menu, and a bar to copy, forward or delete everything selected
     * (`/conversations/:id/forwarded-messages` and `/conversations/:id/messages/delete`). Off by default, for the same
     * reason as `allowStars`.
     */
    allowSelection?: boolean;
    /**
     * Offers, in the details of a conversation with one of my contacts, a name for them only I see
     * (`PUT /contacts/:userId/name`). Off by default, for the same reason as `allowStars`. A name given anywhere shows
     * whether or not this is on, since `chat-api` sends it.
     */
    allowContactNames?: boolean;
    /**
     * Offers folders of my own for conversations: a row of them over the inbox, making and arranging them, and choosing
     * a conversation's (`/me/folders`). Off by default, for the same reason as `allowStars`. Only Baasi's own apps have
     * them: `chat-api` refuses a product's people.
     */
    allowFolders?: boolean;
    /**
     * Offers "Event" beside a group's attachments, a group's events in its details and all of mine from the inbox
     * (`/messages/:id/event`, `/conversations/:id/events` and `/me/events`). Off by default, for the same reason as
     * `allowStars`. An event already in a thread is drawn whether or not this is on. Only Baasi's own groups take one.
     */
    allowEvents?: boolean;
    /**
     * Draws what people say they are doing now ("In a meeting") beside their names, and lets `StatusLineButton` set mine
     * (`/me/status-line`). Off by default, for the same reason as `allowStars`. Only Baasi's own people have one.
     */
    allowStatusLine?: boolean;
    /**
     * Offers "List" beside a conversation's attachments and its lists in its details (`/messages/:id/checklist/items` and
     * `/conversations/:id/checklists`). Off by default, for the same reason as `allowStars`. A list already in a thread
     * is drawn whether or not this is on. Only conversations Baasi's own people made take one.
     */
    allowChecklists?: boolean;
    /**
     * Offers the messages that name me with `@` as a list from the inbox, and in an open group a button that goes to
     * those I have not read (`GET /me/mentions`). Off by default, for the same reason as `allowStars`.
     */
    allowMentions?: boolean;
    /**
     * Offers "Remind me" in a message's menu, my reminders from the inbox and those whose time has come over it
     * (`/messages/:id/reminder` and `/me/reminders`). Off by default, for the same reason as `allowStars`. Only in
     * conversations Baasi's own people made.
     */
    allowReminders?: boolean;
    /**
     * Offers "Contact" beside a conversation's attachments and "Send contact" on a person's card, which pass somebody in
     * Baasi on (`contactUserId` in a send, `/people/:userId/common-groups`). Off by default, for the same reason as
     * `allowStars`. A person already in a thread is drawn whether or not this is on. Only conversations Baasi's own
     * people made take one.
     */
    allowContacts?: boolean;
    /**
     * Gives voice notes speeds, plays the next one I have not heard when one ends, marks those I have not listened to and
     * tells their author when I do (`/messages/:id/heard`). Off by default, for the same reason as `allowStars`.
     */
    allowVoiceExtras?: boolean;
    /**
     * Keeps a message written while Baasi cannot be reached, says it waits, and sends it by itself when the connection is
     * back, in the order they were written; the inbox and the thread then also say that there is no connection. **Off by
     * default**, where such a message is "not sent" with its retry, because an app's own catalogue may not have the words.
     * What waits is held in memory: closing the app loses it, so on the web leaving the page asks first.
     */
    allowOfflineSending?: boolean;
    /**
     * Where this device keeps the speed voice notes are played at. The browser's `localStorage` when absent; a phone's
     * app passes its own, or the speed lasts as long as the app is open. Read once, when the provider mounts.
     */
    voiceSpeedStorage?: ChatVoiceSpeedStorage;
    /** For specs and the gallery: stands in for `socket.io-client`. */
    socketFactory?: ChatSocketFactory;
    children?: ReactNode;
}

/**
 * Everything the kit's hooks and components need, given once at the top of the chat screens.
 *
 * Must sit **inside** the app's `QueryClientProvider`: the kit's state is TanStack Query cache under
 * `chatQueryKeys.all`, in the app's own client, so a sign-out that clears the app's cache clears the
 * conversations too.
 */
export function ChatProvider({
    client,
    realtimeUrl,
    realtimeTicket = false,
    locale,
    timeZone,
    translate: givenTranslate,
    messages,
    currentUserId: givenUserId,
    theme: givenTheme,
    allowStars = false,
    showWhoReacted = false,
    allowSharedMedia = false,
    allowScheduledMessages = false,
    allowJoinApproval = false,
    allowSelection = false,
    allowContactNames = false,
    allowFolders = false,
    allowEvents = false,
    allowStatusLine = false,
    allowChecklists = false,
    allowMentions = false,
    allowReminders = false,
    allowContacts = false,
    allowVoiceExtras = false,
    allowOfflineSending = false,
    voiceSpeedStorage,
    socketFactory,
    children,
}: Readonly<ChatProviderProps>): React.JSX.Element {
    const queryClient = useQueryClient();
    const [typing] = useState(() => new ChatTypingStore());
    const [pending] = useState(() => new ChatPendingStore());
    const [voice] = useState(() => new ChatVoiceStore(voiceSpeedStorage));
    const [readMarks] = useState(() => new Map<UUID, number>());
    // Same key as `useChatProfile`, so the inbox and the profile screen share the one request.
    const { data: profile } = useQuery<ChatProfile, ChatApiError>({
        queryKey: chatQueryKeys.profile(),
        queryFn: ({ signal }) => client.getProfile({ signal }),
        staleTime: 60_000,
        enabled: givenUserId === undefined,
    });
    const currentUserId = givenUserId === undefined ? (profile?.userId ?? null) : givenUserId;
    // Constructing a connection opens nothing; the socket opens when a screen first holds it.
    const realtime = useMemo(
        () =>
            typeof realtimeUrl === 'string' && realtimeUrl.length > 0
                ? new ChatRealtimeConnection({
                      url: realtimeUrl,
                      client,
                      useTicket: realtimeTicket,
                      socketFactory,
                      onFrame: (frame): void => {
                          void applyRealtimeFrame(frame, { queryClient, typing });
                      },
                      onReady: (): void => {
                          void recoverAfterConnect(queryClient);
                      },
                  })
                : null,
        [realtimeUrl, realtimeTicket, client, socketFactory, queryClient, typing],
    );

    useEffect(
        () => (): void => {
            realtime?.close();
        },
        [realtime],
    );

    const sendQueue = useMemo(
        () =>
            new ChatSendQueue({
                pending,
                keepsWaiting: allowOfflineSending,
                reachability: client.reachability,
                upload: (upload, options): Promise<ChatAttachment> =>
                    client.uploadAttachment(upload.file, upload.fields, options),
                send: (entry): Promise<ChatMessage> =>
                    client.sendMessage(entry.conversationId, {
                        clientMessageId: entry.clientMessageId,
                        body: entry.body,
                        replyToMessageId: entry.replyTo?.id ?? null,
                        attachmentIds: uploadedAttachmentIds(entry),
                        mentionUserIds: entry.mentions.map((mention) => mention.userId),
                    }),
                onSent: (message, entry): void => {
                    updateWindow(queryClient, entry.conversationId, (window) => upsertMessage(window, message));
                    pending.remove(entry.conversationId, entry.clientMessageId);
                    void invalidateInboxes(queryClient);
                },
                probe: (): Promise<ChatProfile> => client.getProfile(),
            }),
        [allowOfflineSending, client, pending, queryClient],
    );
    useOfflineSending({ isOn: allowOfflineSending, client, pending, sendQueue });

    // What somebody wrote is theirs: whoever signs in next in the same app must not send it.
    const lastUserId = useRef(currentUserId);
    useEffect(() => {
        const previous = lastUserId.current;
        lastUserId.current = currentUserId;
        if (typeof previous === 'string' && previous !== currentUserId) pending.clear();
    }, [currentUserId, pending]);

    useEffect(
        () => (): void => {
            typing.clear();
        },
        [typing],
    );

    // Written inline too, so keyed on its content for the same reason as the theme below. An app's own `t`
    // is passed straight through, so Iveri's products format exactly as they did.
    const messagesKey = givenTranslate === undefined ? JSON.stringify(messages ?? {}) : '';
    const translate = useMemo<ChatTranslate>(
        () =>
            givenTranslate ??
            createChatTranslator({ locale, messages: JSON.parse(messagesKey || '{}') as ChatMessages }),
        [givenTranslate, locale, messagesKey],
    );

    // A theme is usually written inline, so a new object each render. Keyed on its content, the context
    // only changes, and the chat only redraws, when the brand does.
    const themeKey = JSON.stringify(givenTheme ?? {});
    const theme = useMemo<Partial<ChatTheme>>(() => JSON.parse(themeKey) as Partial<ChatTheme>, [themeKey]);

    const value = useMemo<ChatContextValue>(
        () => ({
            client,
            locale,
            timeZone,
            translate,
            currentUserId,
            realtime,
            typing,
            pending,
            sendQueue,
            voice,
            readMarks,
            theme,
            allowStars,
            showWhoReacted,
            allowSharedMedia,
            allowScheduledMessages,
            allowJoinApproval,
            allowSelection,
            allowContactNames,
            allowFolders,
            allowEvents,
            allowStatusLine,
            allowChecklists,
            allowMentions,
            allowReminders,
            allowContacts,
            allowVoiceExtras,
            allowOfflineSending,
        }),
        [
            client,
            locale,
            timeZone,
            translate,
            currentUserId,
            realtime,
            typing,
            pending,
            sendQueue,
            voice,
            readMarks,
            theme,
            allowStars,
            showWhoReacted,
            allowSharedMedia,
            allowScheduledMessages,
            allowJoinApproval,
            allowSelection,
            allowContactNames,
            allowFolders,
            allowEvents,
            allowStatusLine,
            allowChecklists,
            allowMentions,
            allowReminders,
            allowContacts,
            allowVoiceExtras,
            allowOfflineSending,
        ],
    );

    return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}
