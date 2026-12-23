import type { Nullable, UUID } from '@iveri/contracts';

import { nextVoiceSpeed, parseVoiceSpeed, type ChatVoiceSpeed } from '../util/index.js';

type Listener = () => void;

/** Where a device keeps the speed. The browser's `localStorage` by default; a phone's app supplies its own. */
export interface ChatVoiceSpeedStorage {
    read: () => string | null | Promise<string | null>;
    write: (speed: string) => void | Promise<void>;
}

const STORAGE_KEY = 'iveri-chat.voice-speed';

/** Private browsing and a blocked storage both throw; the speed is then kept only while the page is open. */
export const BROWSER_VOICE_SPEED: ChatVoiceSpeedStorage = {
    read: () => {
        try {
            return typeof localStorage === 'undefined' ? null : localStorage.getItem(STORAGE_KEY);
        } catch {
            return null;
        }
    },
    write: (speed) => {
        try {
            if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, speed);
        } catch {
            // Kept in memory only.
        }
    },
};

/**
 * What every voice note on a page shares: how fast they play, and which one was asked to start because the one before
 * it ended. Each player starts itself, since only it holds its sound.
 */
export class ChatVoiceStore {
    private speed: ChatVoiceSpeed = 1;
    private requestedId: Nullable<UUID> = null;
    private isSpeedChosen = false;
    private readonly listeners = new Set<Listener>();

    constructor(private readonly storage: ChatVoiceSpeedStorage = BROWSER_VOICE_SPEED) {
        void this.restore();
    }

    subscribe = (listener: Listener): (() => void) => {
        this.listeners.add(listener);

        return () => {
            this.listeners.delete(listener);
        };
    };

    getSpeed = (): ChatVoiceSpeed => this.speed;

    getRequestedId = (): Nullable<UUID> => this.requestedId;

    cycleSpeed = (): ChatVoiceSpeed => {
        this.isSpeedChosen = true;
        this.speed = nextVoiceSpeed(this.speed);
        this.tell();
        void this.keep();

        return this.speed;
    };

    /** Asks one player to start, or none. */
    request(messageId: Nullable<UUID>): void {
        if (this.requestedId === messageId) return;
        this.requestedId = messageId;
        this.tell();
    }

    private async restore(): Promise<void> {
        try {
            const speed = parseVoiceSpeed(await this.storage.read());
            // Somebody quicker than the device's storage keeps what they chose.
            if (this.isSpeedChosen || speed === this.speed) return;
            this.speed = speed;
            this.tell();
        } catch {
            // Nothing was kept that can be read: the ordinary speed.
        }
    }

    private async keep(): Promise<void> {
        try {
            await this.storage.write(String(this.speed));
        } catch {
            // The next choice tries again.
        }
    }

    private tell(): void {
        for (const listener of this.listeners) listener();
    }
}
