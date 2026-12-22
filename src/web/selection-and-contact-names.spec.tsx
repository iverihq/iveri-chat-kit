import type { UUID } from '@iveri/contracts';
import { ChatConversationKind, ChatRefusal } from '@iveri/contracts/chat';
import type { ChatConversation, ChatMessage, ChatPersonCard } from '@iveri/contracts/chat';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { chatQueryKeys } from '../query/index.js';
import { CONVERSATION, conversation, ME, message, NINO, ownMessage, participant } from '../testing/fixtures.js';
import { createHarness, type TestHarness } from '../testing/render.js';

import { ChatThread } from './ChatThread.js';
import { GroupInfo } from './GroupInfo.js';

const PATH = `/conversations/${CONVERSATION}`;
const HIKING = '6a4b2f0e-0000-4000-8000-000000000099' as UUID;
const FAMILY = '6a4b2f0e-0000-4000-8000-000000000098' as UUID;

beforeAll(() => {
    Element.prototype.scrollIntoView = function scrollIntoView(): void {
        return undefined;
    };
});

function threadWith(messages: ChatMessage[], allowSelection = true): TestHarness {
    const harness = createHarness({ allowSelection });
    const group = (id: UUID, title: string): ChatConversation =>
        conversation({ id, title, kind: ChatConversationKind.GROUP, isGroup: true, other: null });
    harness.stub.on('GET', PATH, () => ({ body: conversation({ lastSeq: messages.length }) }));
    harness.stub.on('GET', `${PATH}/messages`, () => ({
        body: { hasOlder: false, lastSeq: messages.length, messages },
    }));
    harness.stub.on('GET', '/conversations', () => ({
        body: { nextCursor: null, conversations: [group(HIKING, 'Hiking'), group(FAMILY, 'Family')] },
    }));
    harness.stub.on('POST', `${PATH}/read`, () => ({ status: 204 }));

    return harness;
}

async function startSelecting(body: string): Promise<HTMLElement> {
    const log = await screen.findByRole('log');
    const bubble = (await within(log).findByText(body)).closest<HTMLElement>('[data-message-id]');
    if (bubble === null) throw new Error(`No message says ${body}`);
    await userEvent.click(within(bubble).getByRole('button', { name: 'chat.action.more', hidden: true }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'chat.action.select' }));

    return log;
}

const recent = new Date().toISOString();

describe('choosing several messages', () => {
    it('is not offered unless the app turns it on', async () => {
        const { wrapper } = threadWith([message({ seq: 1, body: 'Meet at nine' })], false);
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper });
        const log = await screen.findByRole('log');
        await within(log).findByText('Meet at nine');
        await userEvent.click(within(log).getByRole('button', { name: 'chat.action.more', hidden: true }));

        expect(screen.getByRole('menuitem', { name: 'chat.action.forward' })).toBeInTheDocument();
        expect(screen.queryByRole('menuitem', { name: 'chat.action.select' })).toBeNull();
    });

    it('keeps the newest message in view when the taller composer comes back', async () => {
        const { wrapper } = threadWith([message({ seq: 1, body: 'Meet at nine' })]);
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper });
        const log = await startSelecting('Meet at nine');
        Object.defineProperty(log, 'scrollHeight', { value: 900, configurable: true });
        await userEvent.keyboard('{Escape}');

        expect(log.scrollTop).toBe(900);
    });

    it('keeps what was being written, and gives the composer back on Escape', async () => {
        const { wrapper } = threadWith([message({ seq: 1, body: 'Meet at nine' })]);
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper });
        const field = await screen.findByRole('textbox', { name: 'chat.composer.label' });
        fireEvent.change(field, { target: { value: 'Half a thought' } });
        await startSelecting('Meet at nine');

        const bar = screen.getByRole('toolbar', { name: 'chat.selection.label' });
        expect(bar).toHaveFocus();
        expect(field.closest('.hidden')).not.toBeNull();

        await userEvent.keyboard('{Escape}');

        expect(screen.queryByRole('toolbar')).toBeNull();
        expect(field).toHaveValue('Half a thought');
        expect(field.closest('.hidden')).toBeNull();
    });

    it('copies the words in the order they were said', async () => {
        const writeText = vi.fn(() => Promise.resolve());
        const { wrapper } = threadWith([message({ seq: 1, body: 'First' }), message({ seq: 2, body: 'Second' })]);
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper });
        const log = await startSelecting('Second');
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
        await userEvent.click(within(log).getByRole('checkbox', { name: 'Nino Beridze. First' }));

        expect(screen.getByRole('status')).toHaveTextContent('chat.selection.count {"count":2}');
        fireEvent.click(screen.getByRole('button', { name: 'chat.action.copy' }));

        expect(writeText).toHaveBeenCalledWith('First\nSecond');
        expect(await screen.findByText('chat.action.copied')).toBeInTheDocument();
    });

    it('forwards one request to each conversation, names the one that refused, and repeats no message on a retry', async () => {
        const first = message({ seq: 1, body: 'First' });
        const second = message({ seq: 2, body: 'Second' });
        const harness = threadWith([first, second]);
        harness.stub.on('POST', `/conversations/${HIKING}/forwarded-messages`, () => ({
            status: 201,
            body: { messages: [] },
        }));
        let refusals = 0;
        harness.stub.on('POST', `/conversations/${FAMILY}/forwarded-messages`, () => {
            refusals += 1;

            return refusals === 1
                ? {
                      status: 403,
                      body: {
                          success: false,
                          error: { code: 'FORBIDDEN', message: 'no', details: { reason: ChatRefusal.ADMINS_ONLY } },
                      },
                  }
                : { status: 201, body: { messages: [] } };
        });
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        const log = await startSelecting('Second');
        await userEvent.click(within(log).getByRole('checkbox', { name: 'Nino Beridze. First' }));
        await userEvent.click(screen.getByRole('button', { name: 'chat.action.forward' }));

        const dialog = await screen.findByRole('dialog', { name: 'chat.forward.title-many {"count":2}' });
        await userEvent.click(await within(dialog).findByRole('checkbox', { name: 'Hiking' }));
        await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Family' }));
        await userEvent.click(within(dialog).getByRole('button', { name: 'chat.forward.send {"count":2}' }));

        expect(await within(dialog).findByText(/chat\.forward\.refused-one.*Family/u)).toBeInTheDocument();
        await userEvent.click(within(dialog).getByRole('button', { name: 'chat.forward.send {"count":1}' }));
        await waitFor(() => {
            expect(screen.queryByRole('dialog')).toBeNull();
        });
        expect(screen.queryByRole('toolbar')).toBeNull();

        const sent = harness.stub.requests.filter((request) => request.path.endsWith('/forwarded-messages'));
        expect(sent.map((request) => request.path)).toEqual([
            `/conversations/${HIKING}/forwarded-messages`,
            `/conversations/${FAMILY}/forwarded-messages`,
            `/conversations/${FAMILY}/forwarded-messages`,
        ]);
        const bodies = sent.map(
            (request) => (request.body as { messages: { messageId: UUID; clientMessageId: UUID }[] }).messages,
        );
        expect(bodies[0].map((entry) => entry.messageId)).toEqual([first.id, second.id]);
        expect(bodies[2]).toEqual(bodies[1]);
        expect(bodies[1][0].clientMessageId).not.toBe(bodies[0][0].clientMessageId);
    });

    it('offers "for everyone" only when each may be, and takes them out of the thread', async () => {
        const mine = ownMessage({ seq: 1, body: 'Mine', sentAt: recent });
        const theirs = message({ seq: 2, body: 'Theirs', sentAt: recent });
        const harness = threadWith([mine, theirs]);
        harness.stub.on('POST', `${PATH}/messages/delete`, () => ({ status: 204 }));
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        const log = await startSelecting('Mine');

        await userEvent.click(screen.getByRole('button', { name: 'chat.delete-message.confirm' }));
        const one = await screen.findByRole('dialog');
        expect(within(one).getByRole('button', { name: 'chat.action.delete-for-everyone' })).toBeInTheDocument();
        await userEvent.click(within(one).getByRole('button', { name: 'chat.common.cancel' }));

        await userEvent.click(within(log).getByRole('checkbox', { name: 'Nino Beridze. Theirs' }));
        await userEvent.click(screen.getByRole('button', { name: 'chat.delete-message.confirm' }));
        const both = await screen.findByRole('dialog', { name: 'chat.selection.delete-title {"count":2}' });
        expect(within(both).queryByRole('button', { name: 'chat.action.delete-for-everyone' })).toBeNull();
        await userEvent.click(within(both).getByRole('button', { name: 'chat.action.delete-for-me' }));

        await waitFor(() => {
            expect(within(log).queryByText('Mine')).toBeNull();
        });
        expect(within(log).queryByText('Theirs')).toBeNull();
        expect(screen.queryByRole('toolbar')).toBeNull();
        expect(harness.stub.requests.find((request) => request.path.endsWith('/messages/delete'))?.body).toEqual({
            messageIds: [mine.id, theirs.id],
            for: 'me',
        });
    });
});

describe('my own name for a contact', () => {
    const card: ChatPersonCard = {
        userId: NINO,
        externalId: null,
        displayName: 'Nino Beridze',
        handle: 'nino',
        avatar: null,
        lastActiveAt: null,
        isErased: false,
    };
    const named: ChatPersonCard = { ...card, displayName: 'Plumber', profileName: 'Nino Beridze' };

    function details(
        isContact: boolean,
        allowContactNames = true,
    ): TestHarness & { setPerson: (p: ChatPersonCard) => void } {
        const harness = createHarness({ allowContactNames });
        let person = card;
        harness.stub.on('GET', PATH, () => ({
            body: conversation({
                title: person.displayName,
                other: person,
                participants: [
                    participant({ userId: ME, displayName: 'Me', isMe: true }),
                    participant({ displayName: person.displayName, profileName: person.profileName }),
                ],
            }),
        }));
        harness.stub.on('GET', '/me', () => ({ body: { userId: ME, isNetwork: true } }));
        harness.stub.on('GET', '/blocks', () => ({ body: [] }));
        harness.stub.on('GET', '/contacts', () => ({ body: isContact ? [{ person, createdAt: recent }] : [] }));

        return {
            ...harness,
            setPerson: (next) => {
                person = next;
            },
        };
    }

    it('is offered for a contact only, and only where the app turns it on', async () => {
        const stranger = details(false);
        const first = render(<GroupInfo conversationId={CONVERSATION} />, { wrapper: stranger.wrapper });
        await screen.findByRole('button', { name: 'chat.person.add-contact' });
        expect(screen.queryByRole('button', { name: 'chat.contact.name' })).toBeNull();
        first.unmount();

        const off = details(true, false);
        render(<GroupInfo conversationId={CONVERSATION} />, { wrapper: off.wrapper });
        await screen.findByRole('button', { name: 'chat.person.remove-contact' });
        expect(screen.queryByRole('button', { name: 'chat.contact.name' })).toBeNull();
    });

    it('is saved, shown with their own name beneath, and given back', async () => {
        const harness = details(true);
        harness.stub.on('PUT', `/contacts/${NINO}/name`, ({ body }) => {
            const next = (body as { name: string | null }).name === null ? card : named;
            harness.setPerson(next);

            return { body: { person: next, createdAt: recent } };
        });
        render(<GroupInfo conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        await userEvent.click(await screen.findByRole('button', { name: 'chat.contact.name' }));
        let dialog = screen.getByRole('dialog', { name: 'chat.contact.name-title {"name":"Nino Beridze"}' });
        expect(within(dialog).queryByRole('button', { name: 'chat.contact.name-reset' })).toBeNull();
        expect(within(dialog).getByRole('button', { name: 'chat.common.save' })).toBeDisabled();
        await userEvent.type(within(dialog).getByRole('textbox'), '  Plumber {Enter}');

        expect(await screen.findByText('Plumber')).toBeInTheDocument();
        expect(screen.getByText('chat.contact.profile-name {"name":"Nino Beridze"}')).toBeInTheDocument();
        expect(screen.queryByRole('dialog')).toBeNull();

        await userEvent.click(screen.getByRole('button', { name: 'chat.contact.name' }));
        dialog = screen.getByRole('dialog');
        expect(within(dialog).getByRole('textbox')).toHaveValue('Plumber');
        await userEvent.click(within(dialog).getByRole('button', { name: 'chat.contact.name-reset' }));

        expect(await screen.findByText('Nino Beridze')).toBeInTheDocument();
        expect(
            harness.stub.requests.filter((request) => request.method === 'PUT').map((request) => request.body),
        ).toEqual([{ name: 'Plumber' }, { name: null }]);
    });

    it('goes with the contact: removing them gives their own name back, in the messages already held too', async () => {
        const harness = details(true);
        harness.setPerson(named);
        harness.stub.on('DELETE', `/contacts/${NINO}`, () => {
            harness.setPerson(card);

            return { status: 204 };
        });
        const key = chatQueryKeys.messages(CONVERSATION);
        const sender = { userId: NINO, displayName: 'Plumber', avatar: null, isErased: false };
        harness.queryClient.setQueryData(key, { messages: [message({ seq: 1, sender })], hasOlder: false, lastSeq: 1 });
        render(<GroupInfo conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        await screen.findByText('Plumber');

        await userEvent.click(await screen.findByRole('button', { name: 'chat.person.remove-contact' }));

        expect(await screen.findByText('Nino Beridze')).toBeInTheDocument();
        expect(
            harness.queryClient.getQueryData<{ messages: ChatMessage[] }>(key)?.messages[0].sender?.displayName,
        ).toBe('Nino Beridze');
    });

    it('never goes into a message: a mention carries the name everybody knows', async () => {
        const harness = createHarness();
        harness.stub.on('GET', PATH, () => ({
            body: conversation({
                kind: ChatConversationKind.GROUP,
                isGroup: true,
                other: null,
                participants: [
                    participant({ userId: ME, displayName: 'Me', isMe: true }),
                    participant({ displayName: 'Plumber', profileName: 'Nino Beridze' }),
                ],
            }),
        }));
        harness.stub.on('GET', `${PATH}/messages`, () => ({ body: { hasOlder: false, lastSeq: 0, messages: [] } }));
        harness.stub.on('POST', `${PATH}/typing`, () => ({ body: {} }));
        harness.stub.on('POST', `${PATH}/messages`, () => ({ status: 201, body: ownMessage() }));
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        await userEvent.type(await screen.findByRole('textbox', { name: 'chat.composer.label' }), '@plu');
        await userEvent.click(await screen.findByRole('option', { name: /Plumber/u }));
        await userEvent.click(screen.getByRole('button', { name: 'chat.composer.send' }));

        await waitFor(() => {
            const sent = harness.stub.requests.find(
                (request) => request.method === 'POST' && request.path === `${PATH}/messages`,
            );
            expect(sent?.body).toMatchObject({ body: '@Nino Beridze', mentionUserIds: [NINO] });
        });
    });
});
