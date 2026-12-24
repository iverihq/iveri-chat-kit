import type { Maybe, UUID } from '@iveri/contracts';
import { createContext, useContext } from 'react';

import type { ChatClient } from '../client/index.js';
import type { ChatTranslate } from '../i18n/index.js';
import type { ChatRealtimeConnection, ChatTypingStore } from '../realtime/index.js';
import type { ChatTheme } from '../theme/index.js';

import type { ChatPendingStore } from './pending-store.js';
import type { ChatSendQueue } from './send-queue.js';
import type { ChatVoiceStore } from './voice-store.js';

export interface ChatContextValue {
    client: ChatClient;
    /** The locale every date, number and plural is formatted in. The app's, never the browser's. */
    locale: string;
    /** The reader's time zone; the device's when absent. */
    timeZone?: string;
    translate: ChatTranslate;
    /** The signed-in person's id in `chat-api`, which own messages and typing frames are compared against. */
    currentUserId: Maybe<UUID>;
    /** Null when no gateway is configured: the kit runs on its poll alone. */
    realtime: Maybe<ChatRealtimeConnection>;
    typing: ChatTypingStore;
    pending: ChatPendingStore;
    /** What takes the pending messages to `chat-api`. */
    sendQueue: ChatSendQueue;
    /** What the voice notes on this page share. */
    voice: ChatVoiceStore;
    /** The highest `seq` this tab has already told `chat-api` it read, per conversation. */
    readMarks: Map<UUID, number>;
    /** The keys of a brand the app named; empty for today's look. Both platforms read it. */
    theme: Partial<ChatTheme>;
    /** Whether messages can be starred, and the starred list is offered. See `ChatProviderProps.allowStars`. */
    allowStars: boolean;
    /** Whether a message's reactions say who chose them. See `ChatProviderProps.showWhoReacted`. */
    showWhoReacted: boolean;
    /** Whether a conversation's details list what was shared in it. See `ChatProviderProps.allowSharedMedia`. */
    allowSharedMedia: boolean;
    /** Whether a message can be written now to go out later. See `ChatProviderProps.allowScheduledMessages`. */
    allowScheduledMessages: boolean;
    /** Whether a group's owners and admins can let people in one by one. See `ChatProviderProps.allowJoinApproval`. */
    allowJoinApproval: boolean;
    /** Whether several messages can be chosen and acted on together. See `ChatProviderProps.allowSelection`. */
    allowSelection: boolean;
    /** Whether a contact can be given a name only I see. See `ChatProviderProps.allowContactNames`. */
    allowContactNames: boolean;
    /** Whether I sort conversations into folders of my own. See `ChatProviderProps.allowFolders`. */
    allowFolders: boolean;
    /** Whether a group can hold events. See `ChatProviderProps.allowEvents`. */
    allowEvents: boolean;
    /** Whether people's status lines are drawn, and mine can be set. See `ChatProviderProps.allowStatusLine`. */
    allowStatusLine: boolean;
    /** Whether a conversation can hold shared lists. See `ChatProviderProps.allowChecklists`. */
    allowChecklists: boolean;
    /** Whether the messages that name me are listed. See `ChatProviderProps.allowMentions`. */
    allowMentions: boolean;
    /** Whether I can be reminded about a message. See `ChatProviderProps.allowReminders`. */
    allowReminders: boolean;
    /** Whether a person can be passed on. See `ChatProviderProps.allowContacts`. */
    allowContacts: boolean;
    /** Whether voice notes have speeds, play on and say they were heard. See `ChatProviderProps.allowVoiceExtras`. */
    allowVoiceExtras: boolean;
    /** Whether a message written without a connection waits for it. See `ChatProviderProps.allowOfflineSending`. */
    allowOfflineSending: boolean;
}

/**
 * Deliberately `null` rather than a working default: a hook outside the provider would otherwise
 * render keys and fetch nothing, which looks like a server problem and is a wiring problem.
 */
export const ChatContext = createContext<ChatContextValue | null>(null);

export function useChatContext(): ChatContextValue {
    const context = useContext(ChatContext);
    if (context === null) throw new Error('A chat-kit hook was used outside a ChatProvider.');

    return context;
}
