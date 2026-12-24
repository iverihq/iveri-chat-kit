import type { UUID } from '@iveri/contracts';
import type { ChatAttachment, SendChatMessageRequest } from '@iveri/contracts/chat';
import { CHAT_VOICE_MAX_SECONDS, ChatAttachmentKind } from '@iveri/contracts/chat';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChatApiError } from '../client/index.js';
import { CONVERSATION, conversation, ME, message, ownMessage } from '../testing/fixtures.js';
import { createHarness, type TestHarness } from '../testing/render.js';

import { ChatThread } from './ChatThread.js';

const DOWN = { status: 503, body: { success: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'down' } } };

interface Net {
    isUp: boolean;
    /** The files' own storage away while everything else answers. */
    canStore: boolean;
    uploads: string[];
    sent: SendChatMessageRequest[];
}

/** A thread with a real client, whose server and uploads can be taken away. */
async function open(
    allowOfflineSending = true,
): Promise<{ harness: TestHarness; net: Net; back: () => Promise<void> }> {
    const harness = createHarness({ allowOfflineSending });
    const net: Net = { isUp: true, canStore: true, uploads: [], sent: [] };
    const on = (path: string, body: unknown): void => {
        harness.stub.on('GET', path, () => (net.isUp ? { body } : DOWN));
    };
    on(`/conversations/${CONVERSATION}`, conversation());
    on('/me', { userId: ME, isNetwork: true });
    on('/blocks', []);
    harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () =>
        net.isUp ? { body: { hasOlder: false, lastSeq: 1, messages: [message({ seq: 1, body: 'Show me' })] } } : DOWN,
    );
    harness.stub.on('POST', `/conversations/${CONVERSATION}/messages`, (request) => {
        if (!net.isUp) return DOWN;
        const body = request.body as SendChatMessageRequest;
        net.sent.push(body);

        return {
            status: 201,
            body: ownMessage({
                seq: 1 + net.sent.length,
                body: body.body ?? null,
                clientMessageId: body.clientMessageId,
            }),
        };
    });
    harness.client.uploadAttachment = (file, fields): Promise<ChatAttachment> => {
        const { name } = file as File;
        if (!net.isUp || !net.canStore) return Promise.reject(ChatApiError.network(new Error('away')));
        net.uploads.push(name);

        return Promise.resolve({
            id: `server-${name}-${net.uploads.length}` as UUID,
            kind: fields.kind,
            url: `http://files.test/${name}`,
            thumbnailUrl: null,
            fileName: name,
            contentType: (file as File).type,
            sizeBytes: 3,
            width: 4,
            height: 3,
            durationMs: null,
            waveform: null,
        });
    };
    render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
    await screen.findByText('Show me');

    return {
        harness,
        net,
        back: async (): Promise<void> => {
            net.isUp = true;
            await act(() => harness.queryClient.refetchQueries());
        },
    };
}

function paste(...names: string[]): void {
    const files = names.map((name) => new File(['abc'], name, { type: 'image/jpeg' }));
    fireEvent.paste(screen.getByRole('textbox'), { clipboardData: { files, items: [], types: ['Files'] } });
}

const sendButton = (): HTMLElement => screen.getByRole('button', { name: 'chat.composer.send' });

const settle = (ms = 0): Promise<void> =>
    act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
    });

beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let made = 0;
    URL.createObjectURL = vi.fn(() => `blob:photo-${(made += 1)}`);
    URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
    vi.useRealTimers();
});

describe('a photo and a lost connection', () => {
    it('uploaded just before the loss, it goes with its words when the connection is back', async () => {
        const { net, back } = await open();
        paste('sea.jpg');
        await waitFor(() => {
            expect(sendButton()).toBeEnabled();
        });
        net.isUp = false;
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Look' } });
        fireEvent.click(sendButton());
        expect(await screen.findAllByText('chat.message.waiting')).not.toHaveLength(0);

        await back();
        await waitFor(() => {
            expect(net.sent).toHaveLength(1);
        });
        expect(net.sent[0]).toMatchObject({ body: 'Look', attachmentIds: ['server-sea.jpg-1'] });
        expect(net.uploads).toEqual(['sea.jpg']);
    });

    it('uploaded a day before the connection is back, it is uploaded again, because the first one is gone', async () => {
        const { net, back } = await open();
        paste('sea.jpg');
        await waitFor(() => {
            expect(sendButton()).toBeEnabled();
        });
        net.isUp = false;
        fireEvent.click(sendButton());
        await screen.findAllByText('chat.message.waiting');
        vi.setSystemTime(Date.now() + 25 * 60 * 60_000);

        await back();
        await waitFor(() => {
            expect(net.sent.map((entry) => entry.attachmentIds)).toEqual([['server-sea.jpg-2']]);
        });
    });

    it('chosen after the loss, it is sent with the words and both arrive later, the photo first', async () => {
        const { net, back } = await open();
        net.isUp = false;
        paste('sea.jpg', 'hill.jpg');
        expect(await screen.findByRole('img', { name: 'sea.jpg: chat.message.waiting' })).toBeInTheDocument();
        expect(screen.queryByRole('alert')).toBeNull();
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Look' } });
        fireEvent.click(sendButton());
        expect(await screen.findAllByText('chat.message.waiting')).not.toHaveLength(0);

        await back();
        await waitFor(() => {
            expect(net.sent).toHaveLength(1);
        });
        expect(net.uploads).toEqual(['sea.jpg', 'hill.jpg']);
        expect(net.sent[0]).toMatchObject({
            body: 'Look',
            attachmentIds: ['server-sea.jpg-1', 'server-hill.jpg-2'],
        });
    });

    it('chosen after the loss and not sent yet, it is uploaded by itself', async () => {
        const { net, back } = await open();
        net.isUp = false;
        paste('sea.jpg');
        await screen.findByRole('img', { name: 'sea.jpg: chat.message.waiting' });

        await back();
        await waitFor(() => {
            expect(net.uploads).toEqual(['sea.jpg']);
        });
        expect(net.sent).toEqual([]);
    });

    it('gives up after a few tries when only the files’ storage is away, and says so', async () => {
        const { harness, net } = await open();
        net.canStore = false;
        const tries = vi.spyOn(harness.client, 'uploadAttachment');
        paste('sea.jpg');
        for (let round = 0; round < 6; round += 1) {
            await settle(50);
            await act(() => harness.queryClient.refetchQueries());
        }

        expect(await screen.findByRole('alert')).toHaveTextContent('chat.composer.upload-failed');
        expect(tries).toHaveBeenCalledTimes(3);
    });

    it('without the option, holds the words back until the photo is there or taken off', async () => {
        const { net } = await open(false);
        net.isUp = false;
        paste('sea.jpg');
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Look' } });
        expect(await screen.findByRole('alert')).toHaveTextContent('chat.composer.upload-failed');
        expect(sendButton()).toBeDisabled();

        net.isUp = true;
        fireEvent.click(screen.getByRole('button', { name: 'chat.common.retry' }));
        await waitFor(() => {
            expect(sendButton()).toBeEnabled();
        });
        expect(screen.queryByRole('alert')).toBeNull();
        fireEvent.click(sendButton());
        await waitFor(() => {
            expect(net.sent.map((entry) => entry.attachmentIds)).toEqual([['server-sea.jpg-1']]);
        });
    });

    it('an upload that stops moving counts as lost, instead of standing still for ever', async () => {
        const { harness, net } = await open();
        net.isUp = false;
        harness.client.uploadAttachment = (_file, _fields, options): Promise<ChatAttachment> => {
            options?.onProgress?.(0.4);

            return new Promise(() => undefined);
        };
        paste('sea.jpg');
        await settle(29_000);
        expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
        await settle(2_000);

        expect(await screen.findByRole('img', { name: 'sea.jpg: chat.message.waiting' })).toBeInTheDocument();
    });
});

describe('a voice note and a lost connection', () => {
    beforeEach(() => {
        class Recorder {
            state = 'inactive';
            mimeType = 'audio/webm';
            ondataavailable: ((event: { data: Blob }) => void) | null = null;
            onstop: (() => void) | null = null;
            static isTypeSupported = (): boolean => true;
            start(): void {
                this.state = 'recording';
            }
            pause(): void {
                this.state = 'paused';
            }
            stop(): void {
                this.state = 'inactive';
                this.ondataavailable?.({ data: new Blob(['voice'], { type: 'audio/webm' }) });
                this.onstop?.();
            }
        }
        vi.stubGlobal('MediaRecorder', Recorder);
        Object.defineProperty(navigator, 'mediaDevices', {
            configurable: true,
            value: { getUserMedia: () => Promise.resolve({ getTracks: () => [{ stop: () => undefined }] }) },
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('is on screen at once, waits, and is not lost', async () => {
        const { harness, net, back } = await open();
        const upload = vi.spyOn(harness.client, 'uploadAttachment');
        net.isUp = false;
        fireEvent.click(screen.getByRole('button', { name: 'chat.composer.record' }));
        const send = await screen.findByRole('button', { name: 'chat.composer.send-voice' });
        await settle(1_500);
        fireEvent.click(send);
        expect(await screen.findAllByText('chat.message.waiting')).not.toHaveLength(0);
        expect(screen.getByRole('button', { name: 'chat.voice.play' })).toBeInTheDocument();

        await back();
        await waitFor(() => {
            expect(net.sent).toHaveLength(1);
        });
        expect(net.sent[0].attachmentIds).toHaveLength(1);
        expect(upload.mock.lastCall?.[1]).toMatchObject({ kind: ChatAttachmentKind.VOICE });
    });

    it('that reaches the longest length stops there and is still there to send', async () => {
        const { net } = await open();
        fireEvent.click(screen.getByRole('button', { name: 'chat.composer.record' }));
        await screen.findByRole('button', { name: 'chat.composer.send-voice' });
        vi.setSystemTime(Date.now() + CHAT_VOICE_MAX_SECONDS * 1000);
        await settle(1_000);
        fireEvent.click(screen.getByRole('button', { name: 'chat.composer.send-voice' }));

        await waitFor(() => {
            expect(net.sent).toHaveLength(1);
        });
    });
});
