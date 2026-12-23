import { ChatConversationKind } from '@iveri/contracts/chat';
import type { ChatConversation, ChatMessage } from '@iveri/contracts/chat';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
    contactMessage,
    CONVERSATION,
    conversation,
    GIORGI,
    ME,
    message,
    NINO,
    participant,
    personCard,
    uuid,
    voiceMessage,
} from '../testing/fixtures.js';
import { createHarness, type TestHarness } from '../testing/render.js';

import { ChatThread } from './ChatThread.js';
import { PersonDialog } from './PersonDialog.js';

const PATH = `/conversations/${CONVERSATION}`;
const ON = { allowContacts: true, allowVoiceExtras: true, allowContactNames: true };

beforeAll(() => {
    Element.prototype.scrollIntoView = function scrollIntoView(): void {
        return undefined;
    };
});

function harnessFor(
    messages: ChatMessage[] = [message({ seq: 1 })],
    data: ChatConversation = conversation({ kind: ChatConversationKind.DIRECT }),
    options: Parameters<typeof createHarness>[0] = ON,
): TestHarness {
    const harness = createHarness(options);
    harness.stub.on('GET', PATH, () => ({ body: data }));
    harness.stub.on('GET', '/me', () => ({ body: { userId: ME, displayName: 'Me', isNetwork: true } }));
    harness.stub.on('GET', '/blocks', () => ({ body: [] }));
    harness.stub.on('GET', '/contacts', () => ({
        body: [{ person: personCard(), addedAt: '2026-11-11T10:00:00.000Z' }],
    }));
    harness.stub.on('GET', '/conversations', () => ({ body: { nextCursor: null, conversations: [data] } }));
    harness.stub.on('GET', `/people/${GIORGI}`, () => ({ body: personCard({ bio: 'Climbs on Sundays' }) }));
    harness.stub.on('GET', `/people/${GIORGI}/common-groups`, () => ({
        body: { groups: [{ conversationId: uuid(), title: 'Saturday hike', avatar: null, memberCount: 5 }] },
    }));
    harness.stub.on('GET', `${PATH}/messages`, () => ({
        body: { hasOlder: false, lastSeq: messages.at(-1)?.seq ?? 0, messages },
    }));
    harness.stub.on('POST', `${PATH}/read`, () => ({ status: 204 }));

    return harness;
}

const requests = (harness: TestHarness, method: string, ending: string): unknown[] =>
    harness.stub.requests
        .filter((request) => request.method === method && request.path.endsWith(ending))
        .map((request) => request.body);

describe('a person passed on', () => {
    it('is drawn with their name and handle, and opens their card where the app can go to a conversation', async () => {
        const onOpenConversation = vi.fn();
        const harness = harnessFor([contactMessage()]);
        render(<ChatThread conversationId={CONVERSATION} onOpenConversation={onOpenConversation} />, {
            wrapper: harness.wrapper,
        });

        await userEvent.click(
            await screen.findByRole('button', { name: 'chat.contact.open {"name":"Giorgi Maisuradze"}' }),
        );
        const dialog = await screen.findByRole('dialog');
        expect(await within(dialog).findByText('Climbs on Sundays')).toBeInTheDocument();
        expect(within(dialog).getByText('@giorgi')).toBeInTheDocument();
        await userEvent.click(await within(dialog).findByRole('button', { name: /Saturday hike/u }));
        expect(onOpenConversation).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('is drawn, and only drawn, with everything off', async () => {
        const harness = harnessFor([contactMessage()], undefined, {});
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        expect(await screen.findByText('@giorgi')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /chat.contact.open/u })).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: 'chat.composer.attach' }));
        expect(screen.queryByRole('menuitem', { name: 'chat.composer.attach-contact' })).not.toBeInTheDocument();
        expect(requests(harness, 'GET', '/common-groups')).toHaveLength(0);
    });

    it('keeps the name it was sent under for a reader who may not see them', async () => {
        const harness = harnessFor([contactMessage(null)]);
        render(<ChatThread conversationId={CONVERSATION} onOpenConversation={vi.fn()} />, { wrapper: harness.wrapper });

        expect(await screen.findByText('Giorgi Maisuradze')).toBeInTheDocument();
        expect(screen.getByText('chat.contact.unavailable')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /chat.contact.open/u })).not.toBeInTheDocument();
    });

    it('is chosen first and sent after, from the composer', async () => {
        const harness = harnessFor();
        harness.stub.on('POST', `${PATH}/messages`, () => ({
            status: 201,
            body: contactMessage(personCard(), { seq: 2, isOwn: true }),
        }));
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        await userEvent.click(await screen.findByRole('button', { name: 'chat.composer.attach' }));
        await userEvent.click(await screen.findByRole('menuitem', { name: 'chat.composer.attach-contact' }));
        const dialog = await screen.findByRole('dialog');
        const send = within(dialog).getByRole('button', { name: 'chat.composer.send' });
        await userEvent.click(send);
        expect(await within(dialog).findByRole('alert')).toHaveTextContent('chat.contact.required');
        await userEvent.click(await within(dialog).findByRole('button', { name: 'Giorgi Maisuradze' }));
        expect(requests(harness, 'POST', '/messages')).toHaveLength(0);
        await userEvent.click(send);
        await waitFor(() => {
            expect(requests(harness, 'POST', '/messages')).toEqual([
                { clientMessageId: expect.any(String) as string, contactUserId: GIORGI },
            ]);
        });
        await waitFor(() => {
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });
    });

    it('asks for a name when I have no contacts, with no heading over an empty list', async () => {
        const harness = harnessFor();
        harness.stub.on('GET', '/contacts', () => ({ body: [] }));
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        await userEvent.click(await screen.findByRole('button', { name: 'chat.composer.attach' }));
        await userEvent.click(await screen.findByRole('menuitem', { name: 'chat.composer.attach-contact' }));

        const dialog = await screen.findByRole('dialog');
        expect(await within(dialog).findByText('chat.people.search-hint')).toBeInTheDocument();
        expect(within(dialog).queryByRole('heading', { name: 'chat.people.contacts' })).not.toBeInTheDocument();
    });

    it('cannot be sent from a product’s conversation', async () => {
        const harness = harnessFor(undefined, conversation({ kind: ChatConversationKind.CONTEXT }));
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        await userEvent.click(await screen.findByRole('button', { name: 'chat.composer.attach' }));
        expect(screen.getAllByRole('menuitem').length).toBeGreaterThan(0);
        expect(screen.queryByRole('menuitem', { name: 'chat.composer.attach-contact' })).not.toBeInTheDocument();
    });
});

describe('a person’s card', () => {
    const show = (harness: TestHarness, onOpenConversation = vi.fn()): void => {
        render(<PersonDialog userId={GIORGI} onOpenConversation={onOpenConversation} onClose={vi.fn()} />, {
            wrapper: harness.wrapper,
        });
    };

    it('sends the person on, naming a conversation that refused and keeping it chosen', async () => {
        const harness = harnessFor();
        harness.stub.on('POST', `${PATH}/messages`, () => ({
            status: 409,
            body: { success: false, error: { code: 'CONFLICT', message: 'Refused' } },
        }));
        show(harness);

        await userEvent.click(await screen.findByRole('button', { name: 'chat.contact.send' }));
        await userEvent.click(await screen.findByRole('checkbox'));
        const send = screen.getByRole('button', { name: 'chat.forward.send {"count":1}' });
        await userEvent.click(send);
        expect(await screen.findByRole('alert')).toHaveTextContent('chat.forward.some-refused');
        await userEvent.click(send);
        await waitFor(() => {
            expect(requests(harness, 'POST', '/messages')).toHaveLength(2);
        });
        const [first, second] = requests(harness, 'POST', '/messages') as { clientMessageId: string }[];
        expect(second.clientMessageId).toBe(first.clientMessageId);

        await userEvent.click(screen.getByRole('button', { name: 'chat.common.cancel' }));
        expect(await screen.findByText('Climbs on Sundays')).toBeInTheDocument();
    });

    it('goes to our conversation', async () => {
        const onOpenConversation = vi.fn();
        const harness = harnessFor();
        harness.stub.on('POST', '/conversations/direct', () => ({ status: 201, body: conversation() }));
        show(harness, onOpenConversation);

        await userEvent.click(await screen.findByRole('button', { name: 'chat.people.message' }));
        await waitFor(() => {
            expect(onOpenConversation).toHaveBeenCalledWith(CONVERSATION);
        });
    });

    it('says when there is nobody to show', async () => {
        const harness = harnessFor();
        harness.stub.on('GET', `/people/${GIORGI}`, () => ({
            status: 404,
            body: { success: false, error: { code: 'NOT_FOUND', message: 'No' } },
        }));
        show(harness);
        expect(await screen.findByText('chat.contact.unavailable')).toBeInTheDocument();
    });

    it('does not say somebody is gone when the request failed', async () => {
        const harness = harnessFor();
        harness.stub.on('GET', `/people/${GIORGI}`, () => ({
            status: 503,
            body: { success: false, error: { code: 'UPSTREAM_UNAVAILABLE', message: 'No' } },
        }));
        show(harness);
        expect(await screen.findByText('chat.error.generic')).toBeInTheDocument();
        expect(screen.queryByText('chat.contact.unavailable')).not.toBeInTheDocument();
    });
});

describe('voice notes', () => {
    let play: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        localStorage.clear();
        play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function start(this: HTMLMediaElement) {
            fireEvent.play(this);

            return Promise.resolve();
        });
        vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    });
    afterEach(() => {
        vi.restoreAllMocks();
    });

    const withHeard = (messages: ChatMessage[], options?: Parameters<typeof createHarness>[0]): TestHarness => {
        const harness = harnessFor(messages, undefined, options ?? ON);
        for (const note of messages) {
            harness.stub.on('PUT', `/messages/${note.id}/heard`, () => ({
                body: { ...note, voice: { isHeard: true } },
            }));
        }

        return harness;
    };

    it('lose their dot when played, tell their author, and the next one starts by itself', async () => {
        const [first, second] = [voiceMessage({ seq: 1 }), voiceMessage({ seq: 2 })];
        const harness = withHeard([first, second]);
        const { container } = render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        expect(await screen.findAllByRole('img', { name: 'chat.voice.unheard' })).toHaveLength(2);
        await userEvent.click(screen.getAllByRole('button', { name: 'chat.voice.play' })[0]);
        await waitFor(() => {
            expect(screen.getAllByRole('img', { name: 'chat.voice.unheard' })).toHaveLength(1);
        });
        fireEvent.ended(container.querySelectorAll('audio')[0]);
        await waitFor(() => {
            expect(harness.stub.requests.filter(({ path }) => path === `/messages/${second.id}/heard`)).toHaveLength(1);
        });
        expect(play).toHaveBeenCalledTimes(2);
        expect(screen.queryByRole('img', { name: 'chat.voice.unheard' })).not.toBeInTheDocument();
    });

    it('share one speed, kept on the device', async () => {
        const { container } = render(<ChatThread conversationId={CONVERSATION} />, {
            wrapper: withHeard([voiceMessage({ seq: 1 }), voiceMessage({ seq: 2 })]).wrapper,
        });

        await userEvent.click((await screen.findAllByRole('button', { name: /chat.voice.speed .*"1×"/u }))[0]);
        expect(screen.getAllByRole('button', { name: /chat.voice.speed .*"1.5×"/u })).toHaveLength(2);
        expect([...container.querySelectorAll('audio')].map((node) => node.playbackRate)).toEqual([1.5, 1.5]);
        expect(localStorage.getItem('iveri-chat.voice-speed')).toBe('1.5');
    });

    it('put the dot back when the server refuses', async () => {
        const note = voiceMessage();
        const harness = harnessFor([note]);
        harness.stub.on('PUT', `/messages/${note.id}/heard`, () => ({ status: 500 }));
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        await userEvent.click(await screen.findByRole('button', { name: 'chat.voice.play' }));
        await waitFor(() => {
            expect(requests(harness, 'PUT', '/heard')).toHaveLength(1);
        });
        expect(await screen.findByRole('img', { name: 'chat.voice.unheard' })).toBeInTheDocument();
    });

    it('say who heard mine', async () => {
        const harness = harnessFor(
            [voiceMessage({ isOwn: true, voice: { isHeard: true, heardBy: [NINO] } })],
            conversation({
                kind: ChatConversationKind.GROUP,
                isGroup: true,
                participants: [participant({ userId: NINO, displayName: 'Nino Beridze' })],
            }),
        );
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        expect(await screen.findByText('chat.voice.heard-by {"names":"Nino Beridze"}')).toBeInTheDocument();
    });

    it('are as they were with everything off, and nobody is told', async () => {
        const harness = withHeard([voiceMessage()], {});
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        await userEvent.click(await screen.findByRole('button', { name: 'chat.voice.play' }));
        expect(screen.queryByRole('img', { name: 'chat.voice.unheard' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /chat.voice.speed/u })).not.toBeInTheDocument();
        expect(requests(harness, 'PUT', '/heard')).toHaveLength(0);
    });
});
