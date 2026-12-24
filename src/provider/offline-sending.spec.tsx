import type { UUID } from '@iveri/contracts';
import type { SendChatMessageRequest } from '@iveri/contracts/chat';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useMessages, useSendMessage } from '../query/index.js';
import { CONVERSATION, ME, NINO, ownMessage } from '../testing/fixtures.js';
import { createHarness, type TestHarness } from '../testing/render.js';
import type { ChatPendingMessage } from '../util/index.js';

import { useChatContext } from './chat-context.js';
import { ChatProvider } from './ChatProvider.js';
import { PROBE_DELAYS_MS, SEND_TIMEOUT_MS } from './send-queue.js';
import { CONNECTION_LOST_AFTER_MS, useChatConnectionLost } from './use-chat.js';

const MESSAGES = `/conversations/${CONVERSATION}/messages`;

const DOWN = { status: 503, body: { success: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'down' } } };

/** `chat-api` that can be taken away and brought back, and remembers what it was sent. */
function server(harness: TestHarness): { isUp: boolean; received: string[]; refuse: string | null } {
    const state = { isUp: true, received: [] as string[], refuse: null as string | null };
    const stored = new Map<string, ReturnType<typeof ownMessage>>();
    harness.stub.on('GET', MESSAGES, () =>
        state.isUp ? { body: { messages: [...stored.values()], hasOlder: false, lastSeq: stored.size } } : DOWN,
    );
    harness.stub.on('GET', '/me', () => (state.isUp ? { body: {} } : DOWN));
    harness.stub.on('POST', MESSAGES, (request) => {
        if (!state.isUp) return DOWN;
        const { body, clientMessageId } = request.body as SendChatMessageRequest;
        if (body === state.refuse) {
            return {
                status: 403,
                body: { success: false, error: { code: 'FORBIDDEN', message: 'no', details: { reason: 'blocked' } } },
            };
        }
        const message =
            stored.get(clientMessageId) ?? ownMessage({ seq: stored.size + 1, body: body ?? null, clientMessageId });
        stored.set(clientMessageId, message);
        state.received.push(body ?? '');

        return { status: 201, body: message };
    });

    return state;
}

async function open(allowOfflineSending = true): Promise<{
    chat: ReturnType<typeof server>;
    harness: TestHarness;
    write: (body: string) => Promise<void>;
    statuses: () => string[];
    current: () => { send: ReturnType<typeof useSendMessage>; isLost: boolean; items: { key: string }[] };
    unmount: () => void;
}> {
    const harness = createHarness({ allowOfflineSending });
    const chat = server(harness);
    const { result, unmount } = renderHook(
        () => ({
            messages: useMessages(CONVERSATION),
            send: useSendMessage(CONVERSATION),
            isLost: useChatConnectionLost(),
        }),
        { wrapper: harness.wrapper },
    );
    await waitFor(() => {
        expect(result.current.messages.isLoading).toBe(false);
    });

    return {
        chat,
        harness,
        write: async (body) => {
            await act(async () => {
                await result.current.send.send({ body });
            });
        },
        statuses: () =>
            result.current.messages.items.map((item) =>
                item.type === 'pending'
                    ? `${item.pending.body ?? ''}: ${item.pending.status}`
                    : `${item.message.body ?? ''}: sent`,
            ),
        current: () => ({
            send: result.current.send,
            isLost: result.current.isLost,
            items: result.current.messages.items,
        }),
        unmount,
    };
}

const pass = (ms: number): Promise<void> =>
    act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
    });

beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
    vi.useRealTimers();
});

describe('writing without a connection', () => {
    it('keeps what was written waiting, and sends it by itself, in order, when Baasi answers again', async () => {
        const { chat, write, statuses } = await open();
        chat.isUp = false;
        for (const body of ['one', 'two', 'three']) await write(body);
        expect(statuses()).toEqual(['one: waiting', 'two: waiting', 'three: waiting']);

        chat.isUp = true;
        await pass(PROBE_DELAYS_MS[1]);

        await waitFor(() => {
            expect(statuses()).toEqual(['one: sent', 'two: sent', 'three: sent']);
        });
        expect(chat.received).toEqual(['one', 'two', 'three']);
    });

    it('posts nothing while Baasi is known to be away, so removing a waiting message is true', async () => {
        const { chat, harness, write, statuses, current } = await open();
        chat.isUp = false;
        await write('one');
        await write('never mind');
        await pass(60_000);
        const posts = harness.stub.requests.filter((request) => request.method === 'POST');
        expect(posts).toHaveLength(1);

        const [, second] = current().items;
        act(() => {
            current().send.discard(second.key.replace('pending:', '') as never);
        });
        chat.isUp = true;
        await pass(60_000);

        await waitFor(() => {
            expect(statuses()).toEqual(['one: sent']);
        });
        expect(chat.received).toEqual(['one']);
    });

    it('does not wait for a refusal, and the messages behind it still go', async () => {
        const { chat, write, statuses } = await open();
        chat.isUp = false;
        chat.refuse = 'refused';
        await write('refused');
        await write('fine');
        chat.isUp = true;
        await pass(PROBE_DELAYS_MS[1]);

        await waitFor(() => {
            expect(statuses()).toEqual(['fine: sent', 'refused: failed']);
        });
    });

    it('gives up on a send nobody answers, and the late answer still settles it', async () => {
        const { harness, statuses, current } = await open();
        let answer: (message: unknown) => void = () => undefined;
        vi.spyOn(harness.client, 'sendMessage').mockImplementation(
            () =>
                new Promise((resolve) => {
                    answer = resolve as typeof answer;
                }),
        );
        act(() => {
            void current().send.send({ body: 'slow' });
        });
        await pass(0);
        expect(statuses()).toEqual(['slow: sending']);

        await pass(SEND_TIMEOUT_MS);
        expect(statuses()[0]).toMatch(/^slow: (waiting|sending)$/u);

        const clientMessageId = current().items[0].key.replace('pending:', '');
        await act(async () => {
            answer(ownMessage({ seq: 1, body: 'slow', clientMessageId: clientMessageId as never }));
            await Promise.resolve();
        });
        await waitFor(() => {
            expect(statuses()).toEqual(['slow: sent']);
        });
    });

    it('says there is no connection only once it has lasted, and stops when it is back', async () => {
        const { chat, write, current } = await open();
        chat.isUp = false;
        await write('hello');
        expect(current().isLost).toBe(false);

        await pass(CONNECTION_LOST_AFTER_MS);
        expect(current().isLost).toBe(true);

        chat.isUp = true;
        await pass(60_000);
        await waitFor(() => {
            expect(current().isLost).toBe(false);
        });
    });

    it('asks before the page closes over a waiting message, and only then', async () => {
        const { chat, write } = await open();
        const leave = (): boolean => window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
        expect(leave()).toBe(true);

        chat.isUp = false;
        await write('hello');

        expect(leave()).toBe(false);
    });

    it('forgets what waits when somebody else signs in', () => {
        const entry: ChatPendingMessage = {
            clientMessageId: CONVERSATION,
            conversationId: CONVERSATION,
            body: 'mine',
            replyTo: null,
            attachments: [],
            uploads: [],
            mentions: [],
            status: 'waiting',
            error: null,
            createdAt: '2026-12-24T10:00:00.000Z',
        };
        let who: UUID = ME;
        const harness = createHarness();
        const { result, rerender } = renderHook(() => useChatContext(), {
            wrapper: ({ children }) => (
                <QueryClientProvider client={harness.queryClient}>
                    <ChatProvider client={harness.client} locale="en" currentUserId={who} allowOfflineSending>
                        {children}
                    </ChatProvider>
                </QueryClientProvider>
            ),
        });
        act(() => {
            result.current.pending.add(entry);
        });
        expect(result.current.pending.waitingConversations()).toEqual([CONVERSATION]);

        who = NINO;
        rerender();
        expect(result.current.pending.waitingConversations()).toEqual([]);
    });

    it('without the option, says "not sent" at once and never says there is no connection', async () => {
        const { chat, write, statuses, current } = await open(false);
        chat.isUp = false;
        await write('hello');
        expect(statuses()).toEqual(['hello: failed']);

        await pass(CONNECTION_LOST_AFTER_MS);
        expect(current().isLost).toBe(false);
        chat.isUp = true;
        await pass(60_000);
        expect(chat.received).toEqual([]);
    });
});
