import { useEffect } from 'react';

import type { ChatClient } from '../client/index.js';

import type { ChatPendingStore } from './pending-store.js';
import type { ChatSendQueue } from './send-queue.js';

/**
 * Runs the send queue while the provider lives, and in a browser listens to what only a browser says: that the device went
 * offline or came back, and that the page is about to close over messages that never went.
 */
export function useOfflineSending({
    isOn,
    client,
    pending,
    sendQueue,
}: Readonly<{ isOn: boolean; client: ChatClient; pending: ChatPendingStore; sendQueue: ChatSendQueue }>): void {
    useEffect(() => sendQueue.start(), [sendQueue]);

    useEffect(() => {
        // React Native has a `window` with no events on it; there the polls and the socket say as much.
        if (!isOn || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;

        const onOffline = (): void => {
            client.reachability?.report(false);
        };
        const onOnline = (): void => {
            sendQueue.probeNow();
        };
        const onLeaving = (event: BeforeUnloadEvent): void => {
            if (pending.waitingConversations().length > 0) event.preventDefault();
        };
        window.addEventListener('offline', onOffline);
        window.addEventListener('online', onOnline);
        window.addEventListener('beforeunload', onLeaving);

        return (): void => {
            window.removeEventListener('offline', onOffline);
            window.removeEventListener('online', onOnline);
            window.removeEventListener('beforeunload', onLeaving);
        };
    }, [client, isOn, pending, sendQueue]);
}
