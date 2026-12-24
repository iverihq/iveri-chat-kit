import { ChatApiError } from './chat-api-error.js';

type Listener = () => void;

/** What a gateway answers when the service behind it is not there: the request may be made again as it is. */
const UNAVAILABLE = new Set([502, 503, 504]);

/** Whether an answer with this status came from Baasi itself, rather than from something in front of it. */
export function isServedStatus(status: number): boolean {
    return !UNAVAILABLE.has(status);
}

/**
 * Whether a request failed because Baasi could not be reached, so that the same request may succeed later with
 * nothing changed. A refusal the person can act on is never one, whatever its status.
 */
export function isUnreachable(error: unknown): boolean {
    return (
        error instanceof ChatApiError &&
        error.refusal === null &&
        (error.isNetworkError || !isServedStatus(error.status))
    );
}

/**
 * Whether the last thing asked of `chat-api` got an answer.
 *
 * Fed by every request the client makes, so nothing has to be asked only to find out: the polls that keep a screen
 * current are what notice both the loss and the return. A device's own "online" is not enough, since a phone on a
 * train says it is online with nothing answering.
 */
export class ChatReachability {
    private reachable = true;
    private readonly listeners = new Set<Listener>();

    isReachable = (): boolean => this.reachable;

    subscribe = (listener: Listener): (() => void) => {
        this.listeners.add(listener);

        return () => {
            this.listeners.delete(listener);
        };
    };

    report(isReachable: boolean): void {
        if (this.reachable === isReachable) return;
        this.reachable = isReachable;
        for (const listener of [...this.listeners]) listener();
    }
}
