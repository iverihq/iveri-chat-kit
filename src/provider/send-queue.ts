import type { Nullable, UUID } from '@iveri/contracts';
import type { ChatMessage } from '@iveri/contracts/chat';

import { ChatApiError, isUnreachable, type ChatReachability } from '../client/index.js';
import type { ChatPendingMessage } from '../util/index.js';

import type { ChatPendingStore } from './pending-store.js';

/** How long one send may stay unanswered before it counts as not having got through. */
export const SEND_TIMEOUT_MS = 20_000;

/** When to ask whether Baasi answers again, while something waits and nothing else has found out. */
export const PROBE_DELAYS_MS = [5_000, 10_000, 30_000, 60_000] as const;

interface ChatSendQueueOptions {
    pending: ChatPendingStore;
    /** Off: a message that did not get through is "not sent" at once, with its retry. */
    keepsWaiting: boolean;
    reachability?: ChatReachability;
    send: (entry: ChatPendingMessage) => Promise<ChatMessage>;
    onSent: (message: ChatMessage, entry: ChatPendingMessage) => void;
    /** Any cheap request: whether it answers is all that matters. */
    probe: () => Promise<unknown>;
}

type Settle = (message: Nullable<ChatMessage>) => void;

/**
 * Takes each message a person sent to `chat-api`, and keeps the ones that cannot get through until they can.
 *
 * - **One at a time per conversation, in the order they were written**, when `keepsWaiting` is on. Sent side by side,
 *   three messages written on a bad line arrive in whatever order the line lets them.
 * - **Nothing is posted while Baasi is known to be out of reach.** A cheap read finds out when it is back, and only then
 *   do the messages go. So "Remove" on a waiting message is true: it is not half way to the server at that moment.
 * - **A message goes again with the same `clientMessageId`**, so one that did arrive, with only its answer lost, is not
 *   stored twice.
 * - **A refusal is not waited for.** Somebody blocked me, the group closed: that message is "not sent" with its reason,
 *   and the ones behind it go on.
 *
 * Kept by the provider, not by a thread, so leaving the conversation does not strand what was written in it.
 */
export class ChatSendQueue {
    private readonly working = new Set<UUID>();
    private readonly settlers = new Map<UUID, Settle>();
    private probeTimer: ReturnType<typeof setTimeout> | null = null;
    private probes = 0;
    private unsubscribe: (() => void) | null = null;

    constructor(private readonly options: ChatSendQueueOptions) {}

    /** Starts listening for the connection's return. The returned stop leaves every message where it is. */
    start(): () => void {
        const { reachability } = this.options;
        this.unsubscribe =
            reachability?.subscribe(() => {
                if (reachability.isReachable()) this.resume();
            }) ?? null;
        if (this.options.pending.waitingConversations().length > 0) this.probeLater();

        return () => {
            this.unsubscribe?.();
            this.unsubscribe = null;
            this.stopProbing();
        };
    }

    /** Resolves with the confirmed message, or null when it was refused or now waits. */
    submit(entry: ChatPendingMessage): Promise<Nullable<ChatMessage>> {
        this.options.pending.add(entry);

        return this.take(entry);
    }

    /** Sends a failed or a waiting message again. */
    retry(entry: ChatPendingMessage): Promise<Nullable<ChatMessage>> {
        if (entry.status === 'waiting') {
            this.probeNow();

            return Promise.resolve(null);
        }
        this.options.pending.update(entry.conversationId, entry.clientMessageId, { status: 'sending', error: null });

        return this.take(entry);
    }

    /** Asks at once whether Baasi answers: the device says it is online again, or the person asked. */
    probeNow(): void {
        if (this.options.pending.waitingConversations().length === 0) return;
        this.stopProbing();
        void this.probe();
    }

    private take(entry: ChatPendingMessage): Promise<Nullable<ChatMessage>> {
        if (!this.options.keepsWaiting) return this.sendAlone(entry);

        return new Promise((resolve) => {
            this.settlers.set(entry.clientMessageId, resolve);
            void this.work(entry.conversationId);
        });
    }

    private async sendAlone(entry: ChatPendingMessage): Promise<Nullable<ChatMessage>> {
        try {
            const message = await this.options.send(entry);
            this.options.onSent(message, entry);

            return message;
        } catch (error: unknown) {
            this.fail(entry, error);

            return null;
        }
    }

    private async work(conversationId: UUID): Promise<void> {
        if (this.working.has(conversationId)) return;
        this.working.add(conversationId);
        try {
            for (let entry = this.next(conversationId); entry !== undefined; entry = this.next(conversationId)) {
                const isReachable = this.isReachable();
                if (isReachable && (await this.attempt(entry))) continue;
                this.hold(conversationId);
                // Somebody just wrote, so it is worth asking now rather than when the next question is due.
                if (!isReachable) this.probeNow();

                return;
            }
        } finally {
            this.working.delete(conversationId);
        }
    }

    private next(conversationId: UUID): ChatPendingMessage | undefined {
        return this.options.pending.list(conversationId).find((entry) => entry.status !== 'failed');
    }

    /** False only when it did not get through, and so waits. */
    private async attempt(entry: ChatPendingMessage): Promise<boolean> {
        const { pending, reachability } = this.options;
        if (entry.status !== 'sending') {
            pending.update(entry.conversationId, entry.clientMessageId, { status: 'sending', error: null });
        }
        try {
            const message = await this.sendInTime(entry);
            this.probes = 0;
            this.settle(entry, message);
        } catch (error: unknown) {
            if (isUnreachable(error)) {
                reachability?.report(false);

                return false;
            }
            this.fail(entry, error);
            this.settle(entry, null);
        }

        return true;
    }

    private async sendInTime(entry: ChatPendingMessage): Promise<ChatMessage> {
        // Confirmed by the send itself, not by whoever waits for it: an answer that comes after the time is up is still
        // the message having arrived.
        const sending = this.options.send(entry).then((message) => {
            this.options.onSent(message, entry);

            return message;
        });
        let timer: ReturnType<typeof setTimeout> | undefined;
        const tooLate = new Promise<never>((_resolve, reject) => {
            timer = setTimeout(() => {
                reject(ChatApiError.network(new Error('chat-api did not answer in time')));
            }, SEND_TIMEOUT_MS);
        });
        try {
            return await Promise.race([sending, tooLate]);
        } finally {
            clearTimeout(timer);
        }
    }

    private fail(entry: ChatPendingMessage, error: unknown): void {
        this.options.pending.update(entry.conversationId, entry.clientMessageId, {
            status: 'failed',
            error: error instanceof ChatApiError ? error : ChatApiError.network(error),
        });
    }

    private hold(conversationId: UUID): void {
        for (const entry of this.options.pending.list(conversationId)) {
            if (entry.status === 'failed') continue;
            this.options.pending.update(conversationId, entry.clientMessageId, { status: 'waiting', error: null });
            this.settle(entry, null);
        }
        this.probeLater();
    }

    private settle(entry: ChatPendingMessage, message: Nullable<ChatMessage>): void {
        this.settlers.get(entry.clientMessageId)?.(message);
        this.settlers.delete(entry.clientMessageId);
    }

    private resume(): void {
        this.stopProbing();
        for (const conversationId of this.options.pending.waitingConversations()) void this.work(conversationId);
    }

    private probeLater(): void {
        if (this.probeTimer !== null) return;
        const delay = PROBE_DELAYS_MS[Math.min(this.probes, PROBE_DELAYS_MS.length - 1)];
        this.probes += 1;
        this.probeTimer = setTimeout(() => {
            this.probeTimer = null;
            void this.probe();
        }, delay);
    }

    private async probe(): Promise<void> {
        if (this.options.pending.waitingConversations().length === 0) return;
        try {
            await this.options.probe();
        } catch (error: unknown) {
            if (isUnreachable(error) || !this.isReachable()) {
                this.probeLater();

                return;
            }
        }
        // It answered, if only to refuse. The client has reported that already; this is for one that reports nothing.
        this.resume();
    }

    private stopProbing(): void {
        if (this.probeTimer !== null) clearTimeout(this.probeTimer);
        this.probeTimer = null;
    }

    private isReachable(): boolean {
        return this.options.reachability?.isReachable() ?? true;
    }
}
