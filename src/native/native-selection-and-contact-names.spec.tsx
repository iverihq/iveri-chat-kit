import type { UUID } from '@iveri/contracts';
import { ChatConversationKind } from '@iveri/contracts/chat';
import type { ChatMessage, ChatPersonCard } from '@iveri/contracts/chat';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { CONVERSATION, conversation, ME, message, NINO, ownMessage } from '../testing/fixtures.js';
import { createHarness, type TestHarness } from '../testing/render.js';

import { ChatConversationDetailsScreen } from './ChatConversationDetailsScreen.js';
import { ChatNativeProvider } from './ChatNativeProvider.js';
import { ChatThreadScreen } from './ChatThreadScreen.js';

const PATH = `/conversations/${CONVERSATION}`;
const HIKING = '6a4b2f0e-0000-4000-8000-000000000099' as UUID;
const recent = new Date().toISOString();

function thread(
    messages: ChatMessage[],
    options: { allowSelection?: boolean; copyText?: (text: string) => void } = {},
): TestHarness {
    const harness = createHarness({ allowSelection: options.allowSelection ?? true });
    harness.stub.on('GET', PATH, () => ({ body: conversation({ lastSeq: messages.length }) }));
    harness.stub.on('GET', `${PATH}/messages`, () => ({
        body: { hasOlder: false, lastSeq: messages.length, messages },
    }));
    harness.stub.on('GET', '/conversations', () => ({
        body: {
            nextCursor: null,
            conversations: [
                conversation({ id: HIKING, title: 'Hiking', kind: ChatConversationKind.GROUP, other: null }),
            ],
        },
    }));
    harness.stub.on('POST', `${PATH}/read`, () => ({ status: 204 }));
    render(
        <ChatNativeProvider capabilities={options.copyText === undefined ? {} : { copyText: options.copyText }}>
            <ChatThreadScreen conversationId={CONVERSATION} />
        </ChatNativeProvider>,
        { wrapper: harness.wrapper },
    );

    return harness;
}

describe('choosing several messages on a phone', () => {
    it('is not offered unless the app turns it on', async () => {
        thread([message({ seq: 1, body: 'Meet at nine' })], { allowSelection: false });
        fireEvent.click(await screen.findByText('Meet at nine'));

        expect(await screen.findByText('chat.action.forward')).toBeInTheDocument();
        expect(screen.queryByText('chat.action.select')).toBeNull();
    });

    it('starts from a message, copies in the order said, and lets go', async () => {
        const copyText = vi.fn();
        thread([message({ seq: 1, body: 'First' }), message({ seq: 2, body: 'Second' })], { copyText });
        fireEvent.click(await screen.findByText('Second'));
        fireEvent.click(await screen.findByText('chat.action.select'));

        expect(await screen.findByRole('checkbox', { name: 'Nino Beridze. Second' })).toBeChecked();
        fireEvent.click(screen.getByRole('checkbox', { name: 'Nino Beridze. First' }));
        expect(screen.getByText('chat.selection.count {"count":2}')).toBeInTheDocument();

        fireEvent.click(screen.getByText('chat.action.copy'));
        expect(copyText).toHaveBeenCalledWith('First\nSecond');
        expect(screen.getByText('chat.action.copied')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'chat.selection.cancel' }));
        expect(screen.queryByRole('checkbox')).toBeNull();
    });

    it('forwards what was chosen in one request and closes', async () => {
        const first = message({ seq: 1, body: 'First' });
        const second = message({ seq: 2, body: 'Second' });
        const harness = thread([first, second]);
        harness.stub.on('POST', `/conversations/${HIKING}/forwarded-messages`, () => ({
            status: 201,
            body: { messages: [] },
        }));
        fireEvent.click(await screen.findByText('Second'));
        fireEvent.click(await screen.findByText('chat.action.select'));
        fireEvent.click(await screen.findByRole('checkbox', { name: 'Nino Beridze. First' }));
        fireEvent.click(screen.getByText('chat.action.forward'));

        expect(await screen.findByText('chat.forward.title-many {"count":2}')).toBeInTheDocument();
        fireEvent.click(await screen.findByText('Hiking'));
        fireEvent.click(screen.getByText('chat.forward.send {"count":1}'));

        await waitFor(() => {
            expect(screen.queryByText(/chat\.selection\.count/u)).toBeNull();
        });
        const sent = harness.stub.requests.filter((request) => request.path.endsWith('/forwarded-messages'));
        expect(sent).toHaveLength(1);
        expect((sent[0].body as { messages: { messageId: UUID }[] }).messages.map((entry) => entry.messageId)).toEqual([
            first.id,
            second.id,
        ]);
    });

    it('says why when the server deletes none of them for everyone, and keeps them', async () => {
        const mine = ownMessage({ seq: 1, body: 'Mine', sentAt: recent });
        const harness = thread([mine]);
        harness.stub.on('POST', `${PATH}/messages/delete`, () => ({
            status: 403,
            body: { success: false, error: { code: 'FORBIDDEN', message: 'Too late' } },
        }));
        fireEvent.click(await screen.findByText('Mine'));
        fireEvent.click(await screen.findByText('chat.action.select'));
        fireEvent.click(await screen.findByText('chat.delete-message.confirm'));
        fireEvent.click(await screen.findByText('chat.action.delete-for-everyone'));

        expect(await screen.findByRole('alert')).toBeInTheDocument();
        expect(screen.getByText('Mine')).toBeInTheDocument();
        expect(harness.stub.requests.find((request) => request.path.endsWith('/messages/delete'))?.body).toEqual({
            messageIds: [mine.id],
            for: 'everyone',
        });
    });
});

describe('my own name for a contact on a phone', () => {
    it('is given from the details and shown with their own name beneath', async () => {
        const card: ChatPersonCard = {
            userId: NINO,
            externalId: null,
            displayName: 'Nino Beridze',
            handle: 'nino',
            avatar: null,
            lastActiveAt: null,
            isErased: false,
        };
        let person = card;
        const harness = createHarness({ allowContactNames: true });
        harness.stub.on('GET', PATH, () => ({ body: conversation({ title: person.displayName, other: person }) }));
        harness.stub.on('GET', '/me', () => ({ body: { userId: ME, isNetwork: true } }));
        harness.stub.on('GET', '/contacts', () => ({ body: [{ person, createdAt: recent }] }));
        harness.stub.on('PUT', `/contacts/${NINO}/name`, () => {
            person = { ...card, displayName: 'Plumber', profileName: 'Nino Beridze' };

            return { body: { person, createdAt: recent } };
        });
        render(
            <ChatNativeProvider>
                <ChatConversationDetailsScreen conversationId={CONVERSATION} />
            </ChatNativeProvider>,
            { wrapper: harness.wrapper },
        );

        fireEvent.click(await screen.findByText('chat.contact.name'));
        fireEvent.change(await screen.findByLabelText('chat.contact.name-label'), { target: { value: 'Plumber' } });
        fireEvent.click(screen.getByText('chat.common.save'));

        expect(await screen.findByText('chat.contact.profile-name {"name":"Nino Beridze"}')).toBeInTheDocument();
        expect(harness.stub.requests.find((request) => request.method === 'PUT')?.body).toEqual({ name: 'Plumber' });
    });
});
