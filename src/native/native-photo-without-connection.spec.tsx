import type { ChatAttachment, SendChatMessageRequest } from '@iveri/contracts/chat';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ChatApiError } from '../client/index.js';
import { CONVERSATION, conversation, message, ownMessage } from '../testing/fixtures.js';
import { createHarness, type TestHarness } from '../testing/render.js';

import { ChatNativeProvider } from './ChatNativeProvider.js';
import { ChatThreadScreen } from './ChatThreadScreen.js';

const PHOTO = { uri: 'file:///sea.jpg', name: 'sea.jpg', type: 'image/jpeg', size: 3, file: new Blob(['abc']) };
const VOICE = {
    uri: 'file:///note.m4a',
    name: 'note.m4a',
    type: 'audio/mp4',
    durationMs: 4_000,
    file: new Blob(['v']),
};

/** A phone's thread whose uploads and sends can be taken away. */
async function open(allowOfflineSending: boolean): Promise<{
    harness: TestHarness;
    net: { isUp: boolean; sent: SendChatMessageRequest[] };
}> {
    const harness = createHarness({ allowOfflineSending });
    const net = { isUp: false, sent: [] as SendChatMessageRequest[] };
    harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({ body: conversation() }));
    harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
        body: { hasOlder: false, lastSeq: 1, messages: [message({ seq: 1, body: 'Show me' })] },
    }));
    harness.stub.on('POST', `/conversations/${CONVERSATION}/messages`, (request) => {
        const body = request.body as SendChatMessageRequest;
        net.sent.push(body);

        return { status: 201, body: ownMessage({ seq: 2, clientMessageId: body.clientMessageId }) };
    });
    harness.client.uploadAttachment = (_file, fields): Promise<ChatAttachment> =>
        net.isUp
            ? Promise.resolve({
                  id: 'uploaded',
                  kind: fields.kind,
                  url: 'http://files.test/1',
              } as unknown as ChatAttachment)
            : Promise.reject(ChatApiError.network(new Error('away')));
    render(
        <ChatNativeProvider
            capabilities={{
                pickImage: () => Promise.resolve([PHOTO]),
                recordVoice: () =>
                    Promise.resolve({ stop: () => Promise.resolve(VOICE), cancel: () => Promise.resolve() }),
            }}
        >
            <ChatThreadScreen conversationId={CONVERSATION} />
        </ChatNativeProvider>,
        { wrapper: harness.wrapper },
    );
    await screen.findByText('Show me');

    return { harness, net };
}

describe('a phone without a connection, with a photo or a voice note', () => {
    it('keeps the photo with its words and sends both when the connection is back', async () => {
        const { harness, net } = await open(true);
        fireEvent.click(screen.getByLabelText('chat.composer.attach-photo'));
        expect(await screen.findByLabelText('sea.jpg: chat.message.waiting')).toBeInTheDocument();
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Look' } });
        fireEvent.click(screen.getByLabelText('chat.composer.send'));
        expect(await screen.findAllByText('chat.message.waiting')).not.toHaveLength(0);

        net.isUp = true;
        await act(() => harness.queryClient.refetchQueries());
        await waitFor(() => {
            expect(net.sent).toHaveLength(1);
        });
        expect(net.sent[0]).toMatchObject({ body: 'Look', attachmentIds: ['uploaded'] });
    });

    it('does not lose a voice note', async () => {
        const { harness, net } = await open(true);
        fireEvent.click(screen.getByLabelText('chat.composer.record'));
        fireEvent.click(await screen.findByLabelText('chat.composer.send-voice'));
        expect(await screen.findAllByText('chat.message.waiting')).not.toHaveLength(0);

        net.isUp = true;
        await act(() => harness.queryClient.refetchQueries());
        await waitFor(() => {
            expect(net.sent.map((entry) => entry.attachmentIds)).toEqual([['uploaded']]);
        });
    });

    it('without the option, says which photo failed and tries it again', async () => {
        const { net } = await open(false);
        fireEvent.click(screen.getByLabelText('chat.composer.attach-photo'));
        expect(await screen.findByText(/chat.composer.upload-failed/)).toBeInTheDocument();

        net.isUp = true;
        fireEvent.click(screen.getByText('chat.common.retry'));
        await waitFor(() => {
            expect(screen.queryByText(/chat.composer.upload-failed/)).toBeNull();
        });
    });
});
