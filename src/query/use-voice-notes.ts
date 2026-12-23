import type { Nullable, UUID } from '@iveri/contracts';
import type { ChatMessage } from '@iveri/contracts/chat';
import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import { useCallback, useSyncExternalStore } from 'react';

import type { ChatApiError } from '../client/index.js';
import { useChatContext } from '../provider/index.js';
import {
    isUnheardVoiceNote,
    nextVoiceNote,
    updateMessage,
    upsertMessage,
    type ChatMessageWindow,
    type ChatVoiceSpeed,
} from '../util/index.js';

import { updateWindow } from './cache.js';
import { chatQueryKeys, NO_ID } from './query-keys.js';

/**
 * Tells the author I listened to their voice note. Drawn at once; a refusal puts the dot back and says nothing, since
 * listening is what was asked for and it worked.
 */
export function useHearVoiceNote(conversationId: UUID): UseMutationResult<ChatMessage, ChatApiError, UUID> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();
    const draw = (messageId: UUID, isHeard: boolean): void => {
        updateWindow(queryClient, conversationId, (window) =>
            updateMessage(window, messageId, (message) =>
                message.voice === null || message.voice === undefined
                    ? message
                    : { ...message, voice: { ...message.voice, isHeard } },
            ),
        );
    };

    return useMutation<ChatMessage, ChatApiError, UUID>({
        mutationFn: (messageId) => client.hearVoiceNote(messageId),
        onMutate: (messageId) => {
            draw(messageId, true);
        },
        onSuccess: (message) => {
            updateWindow(queryClient, conversationId, (window) => upsertMessage(window, message));
        },
        onError: (_error, messageId) => {
            draw(messageId, false);
        },
    });
}

export interface ChatVoicePlayback {
    /** The speed to play at: 1 where the app does not offer others. */
    speed: ChatVoiceSpeed;
    /** Goes to the next speed, for every voice note, and keeps it on this device. Null where it is not offered. */
    cycleSpeed: Nullable<() => ChatVoiceSpeed>;
    /** Whether to mark it as not listened to. */
    isUnheard: boolean;
    /** Whether the one before it has just ended and this one is to start by itself. */
    isRequested: boolean;
    /** Called when it starts playing, however it was started. */
    onStarted: () => void;
    /** Called when it was played to its end, which may ask the next one to start. */
    onFinished: () => void;
    /** Called when it could not start by itself, so nothing goes on waiting for it. */
    onRefused: () => void;
}

const never = (): (() => void) => () => undefined;

/**
 * Everything about playing a voice note that is not sound: the shared speed, telling the author, and what plays next.
 * `message` is null where only the recording is held (the list of what was shared, a message still being sent).
 */
export function useVoicePlayback(message: Nullable<ChatMessage>): ChatVoicePlayback {
    const { allowVoiceExtras, voice } = useChatContext();
    const queryClient = useQueryClient();
    const subscribe = allowVoiceExtras ? voice.subscribe : never;
    const speed = useSyncExternalStore(subscribe, voice.getSpeed, voice.getSpeed);
    const requestedId = useSyncExternalStore(subscribe, voice.getRequestedId, voice.getRequestedId);
    const conversationId = message?.conversationId ?? NO_ID;
    const messageId = message?.id ?? null;
    const { mutate: hear } = useHearVoiceNote(conversationId);
    const isUnheard = allowVoiceExtras && message !== null && isUnheardVoiceNote(message);

    const onStarted = useCallback((): void => {
        voice.request(null);
        if (isUnheard && messageId !== null) hear(messageId);
    }, [voice, isUnheard, messageId, hear]);

    const onFinished = useCallback((): void => {
        if (!allowVoiceExtras || messageId === null) return;
        const window = queryClient.getQueryData<ChatMessageWindow>(chatQueryKeys.messages(conversationId));
        voice.request(nextVoiceNote(window?.messages ?? [], messageId));
    }, [allowVoiceExtras, messageId, conversationId, queryClient, voice]);

    const onRefused = useCallback((): void => {
        voice.request(null);
    }, [voice]);

    return {
        speed: allowVoiceExtras ? speed : 1,
        cycleSpeed: allowVoiceExtras ? voice.cycleSpeed : null,
        isUnheard,
        isRequested: allowVoiceExtras && messageId !== null && requestedId === messageId,
        onStarted,
        onFinished,
        onRefused,
    };
}
