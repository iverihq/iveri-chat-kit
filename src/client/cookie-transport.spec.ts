import { ChatRefusal } from '@iveri/contracts/chat';
import { describe, expect, it, vi } from 'vitest';

import { createFetchStub } from '../testing/fetch-stub.js';

import { ChatApiError } from './chat-api-error.js';
import { CHAT_BFF_CSRF_HEADER, createChatClient } from './create-chat-client.js';

const BFF = 'http://bff.test/api/v1/chat';
const CONVERSATION_ID = '0c000000-0000-4000-8000-000000000001';

/** An `XMLHttpRequest` that records what it was told and answers with the status given. */
function fakeXhr(
    status: number,
    body: unknown,
): {
    create: () => XMLHttpRequest;
    sent: { headers: Record<string, string>; withCredentials: boolean; url: string | null };
} {
    const sent = { headers: {} as Record<string, string>, withCredentials: false, url: null as string | null };
    const create = (): XMLHttpRequest => {
        const xhr = {
            upload: { onprogress: null },
            status,
            responseText: JSON.stringify(body),
            onload: null as null | (() => void),
            onerror: null,
            onabort: null,
            set withCredentials(value: boolean) {
                sent.withCredentials = value;
            },
            open: (_method: string, url: string) => {
                sent.url = url;
            },
            setRequestHeader: (name: string, value: string) => {
                sent.headers[name] = value;
            },
            send: () => {
                queueMicrotask(() => xhr.onload?.());
            },
        };

        return xhr as unknown as XMLHttpRequest;
    };

    return { create, sent };
}

describe('createChatClient in cookie mode', () => {
    it('sends the BFF cookie and the CSRF header, and never a token', async () => {
        const stub = createFetchStub(BFF);
        stub.on('GET', '/conversations', () => ({ body: { conversations: [], nextCursor: null } }));
        stub.on('POST', '/conversations/0c000000-0000-4000-8000-000000000001/read', () => ({ status: 204 }));
        const client = createChatClient({ transport: 'cookie', baseUrl: BFF, fetch: stub.fetch });

        await client.listConversations({});
        await client.markRead(CONVERSATION_ID, { seq: 3 });

        for (const request of stub.requests) {
            expect(request).toMatchObject({ credentials: 'include', csrf: '1', authorization: null });
        }
        expect(CHAT_BFF_CSRF_HEADER).toBe('X-Iveri-Csrf');
        expect(client.transport).toBe('cookie');
        await expect(client.getAccessToken()).resolves.toBeNull();
    });

    it('never retries a 401, because the BFF already refreshed: the session is over and the app is told', async () => {
        const stub = createFetchStub(BFF);
        stub.on('GET', '/me', () => ({
            status: 401,
            body: { success: false, error: { code: 'UNAUTHENTICATED', message: 'Session ended' } },
        }));
        const onSessionEnded = vi.fn();
        const client = createChatClient({ transport: 'cookie', baseUrl: BFF, fetch: stub.fetch, onSessionEnded });

        const failure = await client.getProfile().catch((error: unknown) => error);

        expect(failure).toBeInstanceOf(ChatApiError);
        expect((failure as ChatApiError).status).toBe(401);
        expect(stub.requests).toHaveLength(1);
        expect(onSessionEnded).toHaveBeenCalledTimes(1);
    });

    it('keeps a refusal’s reason as it came through the BFF', async () => {
        const stub = createFetchStub(BFF);
        stub.on('POST', '/conversations/0c000000-0000-4000-8000-000000000001/messages', () => ({
            status: 403,
            body: {
                success: false,
                error: { code: 'FORBIDDEN', message: 'Only admins', details: { reason: ChatRefusal.ADMINS_ONLY } },
            },
        }));
        const client = createChatClient({ transport: 'cookie', baseUrl: BFF, fetch: stub.fetch });

        const failure = await client
            .sendMessage(CONVERSATION_ID, { clientMessageId: '0d000000-0000-4000-8000-000000000002', body: 'hi' })
            .catch((error: unknown) => error);

        expect((failure as ChatApiError).refusal).toBe(ChatRefusal.ADMINS_ONLY);
    });

    it('answers that a refresh is the BFF’s to make, so a socket refused for expiry simply comes back', async () => {
        const client = createChatClient({ transport: 'cookie', baseUrl: BFF, fetch: createFetchStub(BFF).fetch });

        await expect(client.refreshAccessToken()).resolves.toBe(true);
    });

    it('uploads with the cookie and the CSRF header, and no token', async () => {
        const xhr = fakeXhr(201, { id: 'a-1' });
        const client = createChatClient({ transport: 'cookie', baseUrl: BFF, createXhr: xhr.create });

        await client.uploadAttachment(new Blob(['x']), { kind: 'photo' } as never);

        expect(xhr.sent).toEqual({
            url: `${BFF}/attachments`,
            withCredentials: true,
            headers: { Accept: 'application/json', 'X-Iveri-Csrf': '1' },
        });
    });

    it('tells the app once when an upload is refused for the session, without retrying', async () => {
        const xhr = fakeXhr(401, { success: false, error: { code: 'UNAUTHENTICATED', message: 'Session ended' } });
        const onSessionEnded = vi.fn();
        const client = createChatClient({
            transport: 'cookie',
            baseUrl: BFF,
            createXhr: xhr.create,
            onSessionEnded,
        });

        await expect(client.uploadAttachment(new Blob(['x']), { kind: 'photo' } as never)).rejects.toBeInstanceOf(
            ChatApiError,
        );
        expect(onSessionEnded).toHaveBeenCalledTimes(1);
    });
});

describe('createChatClient in bearer mode, unchanged by cookie mode', () => {
    it('presents the token, sends no CSRF header and leaves cookies to the browser’s default', async () => {
        const stub = createFetchStub();
        stub.on('GET', '/me', () => ({ body: { userId: 'me' } }));
        const client = createChatClient({
            baseUrl: 'http://chat.test/api/v1',
            getAccessToken: () => 'token-1',
            fetch: stub.fetch,
        });

        await client.getProfile();

        expect(stub.requests[0]).toMatchObject({ authorization: 'Bearer token-1', csrf: null, credentials: undefined });
        expect(client.transport).toBe('bearer');
    });

    it('uploads with the token and without credentials or a CSRF header', async () => {
        const xhr = fakeXhr(201, { id: 'a-1' });
        const client = createChatClient({
            baseUrl: 'http://chat.test/api/v1',
            getAccessToken: () => 'token-1',
            createXhr: xhr.create,
        });

        await client.uploadAttachment(new Blob(['x']), { kind: 'photo' } as never);

        expect(xhr.sent).toEqual({
            url: 'http://chat.test/api/v1/attachments',
            withCredentials: false,
            headers: { Accept: 'application/json', Authorization: 'Bearer token-1' },
        });
    });
});
