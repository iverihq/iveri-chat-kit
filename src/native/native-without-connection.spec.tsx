import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CONVERSATION, conversation, message } from '../testing/fixtures.js';
import { createHarness } from '../testing/render.js';

import { ChatInboxScreen } from './ChatInboxScreen.js';
import { ChatNativeProvider } from './ChatNativeProvider.js';
import { ChatThreadScreen } from './ChatThreadScreen.js';

const DOWN = { status: 503, body: { success: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'down' } } };

describe('a phone without a connection', () => {
    it('says the message waits and that there is no connection, and lets the message be taken away', async () => {
        const harness = createHarness({ allowOfflineSending: true });
        harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({ body: conversation() }));
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 1, messages: [message({ seq: 1, body: 'Are you coming?' })] },
        }));
        harness.stub.on('POST', `/conversations/${CONVERSATION}/messages`, () => DOWN);
        render(
            <ChatNativeProvider>
                <ChatThreadScreen conversationId={CONVERSATION} />
            </ChatNativeProvider>,
            { wrapper: harness.wrapper },
        );
        await screen.findByText('Are you coming?');
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'On my way' } });
        fireEvent.click(screen.getByLabelText('chat.composer.send'));

        expect(await screen.findByText('chat.message.waiting')).toBeInTheDocument();
        expect(screen.getByLabelText('chat.message.waiting')).toBeInTheDocument();
        expect(await screen.findByText('chat.connection.lost', {}, { timeout: 4_000 })).toBeInTheDocument();

        fireEvent.click(screen.getByText('chat.message.discard'));
        await waitFor(() => {
            expect(screen.queryByText('On my way')).toBeNull();
        });
    }, 10_000);

    it('shows the app’s own first steps in an empty inbox', async () => {
        const harness = createHarness();
        harness.stub.on('GET', '/conversations', () => ({ body: { conversations: [], nextCursor: null } }));
        render(
            <ChatNativeProvider>
                <ChatInboxScreen onSelectConversation={() => undefined} emptyInbox={<p>First steps</p>} showSearch />
            </ChatNativeProvider>,
            { wrapper: harness.wrapper },
        );

        expect(await screen.findByText('First steps')).toBeInTheDocument();
        expect(screen.queryByText('chat.inbox.empty.inbox')).toBeNull();
        expect(screen.queryByLabelText('chat.inbox.search.label')).toBeNull();
    });
});
