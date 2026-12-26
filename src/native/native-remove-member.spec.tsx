import { ChatConversationKind, ChatParticipantRole } from '@iveri/contracts/chat';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CONVERSATION, conversation, ME, GIORGI, participant } from '../testing/fixtures.js';
import { createHarness, type TestHarness } from '../testing/render.js';

import { ChatConversationDetailsScreen } from './ChatConversationDetailsScreen.js';
import { ChatNativeProvider } from './ChatNativeProvider.js';

const PATH = `/conversations/${CONVERSATION}`;

const show = (isNetwork: boolean, removal: { status?: number; body?: unknown } = {}): TestHarness => {
    const harness = createHarness({ allowContactNames: true });
    const group = conversation({
        kind: ChatConversationKind.GROUP,
        title: 'Saturday dinner',
        isGroup: true,
        other: null,
        myRole: ChatParticipantRole.OWNER,
        participants: [
            participant({ userId: ME, isMe: true, role: ChatParticipantRole.OWNER }),
            participant({ userId: GIORGI, displayName: 'Giorgi' }),
        ],
    });
    harness.stub.on('GET', PATH, () => ({ body: group }));
    harness.stub.on('GET', '/me', () => ({ body: { userId: ME, isNetwork } }));
    harness.stub.on('GET', '/contacts', () => ({ body: [] }));
    harness.stub.on('GET', `${PATH}/invite-links`, () => ({ body: [] }));
    harness.stub.on('DELETE', `${PATH}/members/${GIORGI}`, () => ({ body: group, ...removal }));
    render(
        <ChatNativeProvider>
            <ChatConversationDetailsScreen conversationId={CONVERSATION} />
        </ChatNativeProvider>,
        { wrapper: harness.wrapper },
    );

    return harness;
};

const ask = async (): Promise<void> => {
    fireEvent.click(await screen.findByText('Giorgi'));
    fireEvent.click(screen.getByText('chat.group.remove'));
    expect(await screen.findByText('chat.group.remove-title {"name":"Giorgi"}')).toBeInTheDocument();
};

const removals = (harness: TestHarness): number =>
    harness.stub.requests.filter((request) => request.method === 'DELETE').length;

describe('removing somebody from a group on a phone', () => {
    it('asks first, says that links will not let them back, and removes only on yes', async () => {
        const harness = show(true);
        await ask();

        expect(await screen.findByText('chat.group.remove-body-links')).toBeInTheDocument();
        expect(removals(harness)).toBe(0);

        fireEvent.click(screen.getByRole('button', { name: 'chat.group.remove' }));
        await waitFor(() => {
            expect(screen.queryByText('chat.group.remove-body-links')).toBeNull();
        });
        expect(removals(harness)).toBe(1);
    });

    it('removes nobody when it is called off, and speaks of no links in an app of its own', async () => {
        const harness = show(false);
        await ask();

        expect(screen.getByText('chat.group.remove-body')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'chat.common.cancel' }));
        expect(screen.queryByText('chat.group.remove-body')).toBeNull();
        expect(removals(harness)).toBe(0);
    });

    it('keeps the question open and says what went wrong', async () => {
        show(true, { status: 403, body: { error: { code: 'FORBIDDEN', message: 'In English' } } });
        await ask();

        fireEvent.click(screen.getByRole('button', { name: 'chat.group.remove' }));
        expect(await screen.findByRole('alert')).toBeInTheDocument();
        expect(screen.getByText('chat.group.remove-title {"name":"Giorgi"}')).toBeInTheDocument();
    });
});
