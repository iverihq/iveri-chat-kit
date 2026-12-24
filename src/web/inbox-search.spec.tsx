import type { ChatConversation } from '@iveri/contracts/chat';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { CONVERSATION, conversation } from '../testing/fixtures.js';
import { createHarness, type TestHarness } from '../testing/render.js';

import { ChatInbox } from './ChatInbox.js';

const OLD = 'a0000000-0000-4000-8000-000000000001' as ChatConversation['id'];

function inbox(searchStatus = 200): { harness: TestHarness; onSelect: ReturnType<typeof vi.fn> } {
    const harness = createHarness();
    const group = (id: ChatConversation['id'], title: string): ChatConversation =>
        conversation({ id, title, isGroup: true, other: null });
    harness.stub.on('GET', '/conversations', (request) =>
        request.query.get('cursor') === null
            ? { body: { conversations: [group(CONVERSATION, 'Saturday hike')], nextCursor: 'next' } }
            : { body: { conversations: [group(OLD, 'Spring garden')], nextCursor: null } },
    );
    harness.stub.on('GET', '/search/messages', () => ({ status: searchStatus, body: searchStatus === 200 ? [] : {} }));
    const onSelect = vi.fn();
    render(<ChatInbox onSelectConversation={onSelect} />, { wrapper: harness.wrapper });

    return { harness, onSelect };
}

const typeIn = (value: string): void => {
    fireEvent.change(screen.getByRole('searchbox'), { target: { value } });
};

describe('searching the inbox', () => {
    it('finds a conversation that is not on screen yet, and asks for the rest of the list only once', async () => {
        const { harness, onSelect } = inbox();
        await screen.findByText('Saturday hike');
        typeIn('gard');
        expect(await screen.findByText('Spring garden')).toBeInTheDocument();
        typeIn('garden');
        fireEvent.click(await screen.findByText('Spring garden'));

        expect(onSelect).toHaveBeenCalledWith(OLD);
        const later = harness.stub.requests.filter((request) => request.query.get('cursor') === 'next');
        expect(later).toHaveLength(1);
    });

    it('says the search did not work rather than that nothing matches', async () => {
        inbox(500);
        await screen.findByText('Saturday hike');
        typeIn('zebra');

        expect(await screen.findByRole('alert')).toHaveTextContent('chat.thread.search.error');
        expect(screen.queryByText(/chat\.inbox\.search\.empty/u)).toBeNull();
    });
});
