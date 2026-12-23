import { ChatConversationKind } from '@iveri/contracts/chat';
import type { ChatConversation, ChatMessage } from '@iveri/contracts/chat';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
    contactMessage,
    CONVERSATION,
    conversation,
    GIORGI,
    ME,
    message,
    personCard,
    voiceMessage,
} from '../testing/fixtures.js';
import { createHarness, type TestHarness } from '../testing/render.js';

import { ChatNativeProvider } from './ChatNativeProvider.js';
import { ChatThreadScreen } from './ChatThreadScreen.js';
import type { ChatNativeCapabilities } from './native-context.js';
import { SendContactSheet } from './SendContactSheet.js';

const PATH = `/conversations/${CONVERSATION}`;

beforeEach(() => {
    localStorage.clear();
});

function harnessFor(
    messages: ChatMessage[] = [message({ seq: 1 })],
    data: ChatConversation = conversation({ kind: ChatConversationKind.DIRECT }),
    options: Parameters<typeof createHarness>[0] = { allowContacts: true, allowVoiceExtras: true },
): TestHarness {
    const harness = createHarness(options);
    harness.stub.on('GET', PATH, () => ({ body: data }));
    harness.stub.on('GET', '/me', () => ({ body: { userId: ME, displayName: 'Me', isNetwork: true } }));
    harness.stub.on('GET', '/contacts', () => ({
        body: [{ person: personCard(), addedAt: '2026-11-11T10:00:00.000Z' }],
    }));
    harness.stub.on('GET', '/conversations', () => ({ body: { nextCursor: null, conversations: [data] } }));
    harness.stub.on('GET', `${PATH}/messages`, () => ({
        body: { hasOlder: false, lastSeq: messages.at(-1)?.seq ?? 0, messages },
    }));
    for (const entry of messages) {
        harness.stub.on('PUT', `/messages/${entry.id}/heard`, () => ({ body: { ...entry, voice: { isHeard: true } } }));
    }

    return harness;
}

function show(harness: TestHarness, element: React.JSX.Element, capabilities: ChatNativeCapabilities = {}): void {
    render(<ChatNativeProvider capabilities={capabilities}>{element}</ChatNativeProvider>, {
        wrapper: harness.wrapper,
    });
}
const requests = (harness: TestHarness, method: string, ending: string): unknown[] =>
    harness.stub.requests
        .filter((request) => request.method === method && request.path.endsWith(ending))
        .map((request) => request.body);

describe('a person passed on, on a phone', () => {
    it('opens the app’s own screen of them, where it has one', async () => {
        const onOpenPerson = vi.fn();
        show(
            harnessFor([contactMessage()]),
            <ChatThreadScreen conversationId={CONVERSATION} onOpenPerson={onOpenPerson} />,
        );
        fireEvent.click(await screen.findByRole('button', { name: 'chat.contact.open {"name":"Giorgi Maisuradze"}' }));
        expect(onOpenPerson).toHaveBeenCalledWith(GIORGI);
    });

    it('is chosen and sent from the composer', async () => {
        const harness = harnessFor();
        harness.stub.on('POST', `${PATH}/messages`, () => ({
            status: 201,
            body: contactMessage(personCard(), { seq: 2 }),
        }));
        show(harness, <ChatThreadScreen conversationId={CONVERSATION} />);

        fireEvent.click(await screen.findByRole('button', { name: 'chat.composer.attach-contact' }));
        fireEvent.click(await screen.findByRole('radio'));
        fireEvent.click(screen.getByText('chat.composer.send'));
        await waitFor(() => {
            expect(requests(harness, 'POST', '/messages')).toEqual([
                { clientMessageId: expect.any(String) as string, contactUserId: GIORGI },
            ]);
        });
        await waitFor(() => {
            expect(screen.queryByRole('radio')).not.toBeInTheDocument();
        });
    });

    it('is sent to a conversation from their own screen', async () => {
        const harness = harnessFor();
        const onClose = vi.fn();
        harness.stub.on('POST', `${PATH}/messages`, () => ({ status: 201, body: contactMessage() }));
        show(harness, <SendContactSheet person={personCard()} onClose={onClose} />);

        fireEvent.click(await screen.findByRole('checkbox'));
        fireEvent.click(screen.getByText('chat.forward.send {"count":1}'));
        await waitFor(() => {
            expect(onClose).toHaveBeenCalled();
        });
        expect(requests(harness, 'POST', '/messages')).toHaveLength(1);
    });
});

describe('voice notes on a phone', () => {
    it('play at the speed chosen, tell their author, and start the next one', async () => {
        const [first, second] = [voiceMessage({ seq: 1 }), voiceMessage({ seq: 2 })];
        const harness = harnessFor([first, second]);
        const setRate = vi.fn();
        const playAudio = vi.fn((_url: string, _options: { onFinish: () => void; rate?: number }) =>
            Promise.resolve({ stop: () => Promise.resolve(), setRate }),
        );
        show(harness, <ChatThreadScreen conversationId={CONVERSATION} />, { playAudio });

        expect(await screen.findAllByLabelText('chat.voice.unheard')).toHaveLength(2);
        fireEvent.click(screen.getAllByRole('button', { name: /chat.voice.speed/u })[0]);
        // An inverted list: the newest is first in the page.
        fireEvent.click(screen.getAllByRole('button', { name: 'chat.voice.play' })[1]);
        await waitFor(() => {
            expect(playAudio).toHaveBeenCalledTimes(1);
        });
        const [url, options] = playAudio.mock.calls[0];
        expect(url).toBe(first.attachments[0].url);
        expect(options.rate).toBe(1.5);
        await waitFor(() => {
            expect(screen.getAllByLabelText('chat.voice.unheard')).toHaveLength(1);
        });

        fireEvent.click(screen.getAllByRole('button', { name: /chat.voice.speed/u })[0]);
        expect(setRate).toHaveBeenLastCalledWith(2);
        act(() => {
            options.onFinish();
        });
        await waitFor(() => {
            expect(playAudio.mock.calls[1]?.[0]).toBe(second.attachments[0].url);
        });
        await waitFor(() => {
            expect(requests(harness, 'PUT', '/heard')).toHaveLength(2);
        });
    });

    it('are as they were with everything off', async () => {
        const harness = harnessFor([voiceMessage()], undefined, {});
        const playAudio = vi.fn(() => Promise.resolve({ stop: () => Promise.resolve() }));
        show(harness, <ChatThreadScreen conversationId={CONVERSATION} />, { playAudio });

        fireEvent.click(await screen.findByRole('button', { name: 'chat.voice.play' }));
        await waitFor(() => {
            expect(playAudio).toHaveBeenCalledTimes(1);
        });
        expect(screen.queryByLabelText('chat.voice.unheard')).not.toBeInTheDocument();
        expect(requests(harness, 'PUT', '/heard')).toHaveLength(0);
    });
});
