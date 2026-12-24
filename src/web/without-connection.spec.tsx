import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CONVERSATION, conversation, ME, message } from '../testing/fixtures.js';
import { createHarness, type TestHarness } from '../testing/render.js';

import { ChatInbox } from './ChatInbox.js';
import { ChatThread } from './ChatThread.js';

const DOWN = { status: 503, body: { success: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'down' } } };

function chat(options: Parameters<typeof createHarness>[0] = {}): { harness: TestHarness; net: { isUp: boolean } } {
    const harness = createHarness({ allowOfflineSending: true, ...options });
    const net = { isUp: true };
    const on = (path: string, body: unknown): void => {
        harness.stub.on('GET', path, () => (net.isUp ? { body } : DOWN));
    };
    on(`/conversations/${CONVERSATION}`, conversation());
    on(`/conversations/${CONVERSATION}/messages`, {
        hasOlder: false,
        lastSeq: 1,
        messages: [message({ seq: 1, body: 'Are you coming?' })],
    });
    on('/me', { userId: ME, isNetwork: true });
    on('/blocks', []);
    harness.stub.on('POST', `/conversations/${CONVERSATION}/messages`, () => DOWN);

    return { harness, net };
}

async function write(text: string): Promise<void> {
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: text } });
    fireEvent.click(screen.getByRole('button', { name: 'chat.composer.send' }));
}

describe('a thread without a connection', () => {
    it('keeps the conversation open, says the message waits, and lets it be taken away', async () => {
        const { harness, net } = chat();
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        await screen.findByText('Are you coming?');
        net.isUp = false;
        await write('On my way');

        expect(await screen.findAllByText('chat.message.waiting')).not.toHaveLength(0);
        await act(() => harness.queryClient.refetchQueries());
        expect(screen.getByText('Are you coming?')).toBeInTheDocument();
        expect(await screen.findByText('chat.connection.lost', {}, { timeout: 4_000 })).toBeInTheDocument();
        expect(screen.getByText('chat.connection.lost-hint')).toBeInTheDocument();
        expect(screen.queryByText('chat.message.failed')).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: 'chat.message.discard' }));
        await waitFor(() => {
            expect(screen.queryByText('On my way')).toBeNull();
        });
    }, 10_000);

    it('still closes a conversation I was removed from', async () => {
        const { harness } = chat();
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        await screen.findByText('Are you coming?');
        harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({
            status: 404,
            body: { success: false, error: { code: 'RESOURCE_NOT_FOUND', message: 'gone' } },
        }));
        await act(() => harness.queryClient.refetchQueries());

        expect(await screen.findByText('chat.error.not-found')).toBeInTheDocument();
    });
});

describe('the inbox', () => {
    const inboxOf = (harness: TestHarness, net: { isUp: boolean }, conversations: unknown[]): void => {
        harness.stub.on('GET', '/conversations', () =>
            net.isUp ? { body: { conversations, nextCursor: null } } : DOWN,
        );
    };

    it('keeps the list on screen when a refresh does not get through', async () => {
        const { harness, net } = chat();
        inboxOf(harness, net, [conversation()]);
        render(<ChatInbox onSelectConversation={() => undefined} />, { wrapper: harness.wrapper });
        await screen.findAllByRole('listitem');
        const before = screen.getAllByRole('listitem').length;
        net.isUp = false;
        await act(() => harness.queryClient.refetchQueries());

        expect(screen.getAllByRole('listitem')).toHaveLength(before);
        expect(screen.queryByText('chat.inbox.error')).toBeNull();
    });

    it('shows the app’s own first steps in an empty inbox, and only there', async () => {
        const { harness, net } = chat();
        inboxOf(harness, net, []);
        render(
            <ChatInbox
                onSelectConversation={() => undefined}
                onNewConversation={() => undefined}
                emptyInbox={<p>First steps</p>}
            />,
            { wrapper: harness.wrapper },
        );
        expect(await screen.findByText('First steps')).toBeInTheDocument();
        expect(screen.queryByText('chat.inbox.empty.inbox')).toBeNull();
        expect(screen.queryByRole('button', { name: 'chat.inbox.new' })).toBeNull();

        fireEvent.click(screen.getByRole('tab', { name: 'chat.inbox.tab.archived' }));
        expect(await screen.findByText('chat.inbox.empty.archived')).toBeInTheDocument();
        expect(screen.queryByText('First steps')).toBeNull();
        expect(screen.getByRole('button', { name: 'chat.inbox.new' })).toBeInTheDocument();
    });
});
