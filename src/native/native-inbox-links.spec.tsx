import { ChatConversationKind } from '@iveri/contracts/chat';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { conversation, reminder } from '../testing/fixtures.js';
import { createHarness } from '../testing/render.js';

import { ChatInboxScreen } from './ChatInboxScreen.js';
import { ChatNativeProvider } from './ChatNativeProvider.js';

const ALL = { allowMentions: true, allowStars: true, allowEvents: true, allowReminders: true, allowFolders: true };

function inbox(options: Parameters<typeof createHarness>[0], dueReminders = 0): void {
    const harness = createHarness(options);
    const due = Array.from({ length: dueReminders }, () =>
        reminder({ remindAt: new Date(Date.now() - 60_000).toISOString(), isDue: true }),
    );
    harness.stub.on('GET', '/conversations', () => ({
        body: { nextCursor: null, conversations: [conversation({ kind: ChatConversationKind.DIRECT })] },
    }));
    harness.stub.on('GET', '/me/reminders', () => ({ body: { reminders: due } }));
    harness.stub.on('GET', '/me/folders', () => ({
        body: { folders: [], inbox: { conversationCount: 1, unreadCount: 0, hasMarkedUnread: false } },
    }));
    render(
        <ChatNativeProvider>
            <ChatInboxScreen onSelectConversation={() => undefined} />
        </ChatNativeProvider>,
        { wrapper: harness.wrapper },
    );
}

describe('the links over the phone’s inbox', () => {
    it('are two and "More", which says how many it holds and lists them by their whole names', async () => {
        inbox(ALL);

        expect(await screen.findByRole('button', { name: 'chat.inbox.links.mentions' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'chat.inbox.links.starred' })).toBeInTheDocument();
        expect(screen.queryByText('chat.event.mine-title')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'chat.inbox.links.more-label {"count":3}' }));
        expect(await screen.findByRole('button', { name: 'chat.event.mine-title' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'chat.folders.title' })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'chat.reminder.mine-title' }));

        expect(await screen.findByRole('heading', { name: 'chat.reminder.mine-title' })).toBeInTheDocument();
        await waitFor(() => {
            expect(screen.queryByText('chat.inbox.links.more')).toBeNull();
        });
    });

    it('open the folders from "More" in the same sheet', async () => {
        inbox(ALL);
        fireEvent.click(await screen.findByRole('button', { name: /^chat\.inbox\.links\.more-label/u }));
        fireEvent.click(await screen.findByRole('button', { name: 'chat.folders.title' }));

        expect(await screen.findByText('chat.folders.new')).toBeInTheDocument();
        expect(screen.queryByRole('heading', { name: 'chat.inbox.links.more' })).toBeNull();
    });

    it('mark "More" while a reminder behind it is due, and say it', async () => {
        inbox(ALL, 2);

        const more = await screen.findByRole('button', {
            name: 'chat.inbox.links.more-label {"count":3}. chat.reminder.due {"count":2}',
        });
        expect(more).toHaveTextContent('2');
        fireEvent.click(more);
        expect(
            await screen.findByRole('button', { name: 'chat.reminder.mine-title. chat.reminder.due {"count":2}' }),
        ).toHaveTextContent('2');
    });

    it('stand without "More" when there are three', async () => {
        inbox({ allowMentions: true, allowStars: true, allowReminders: true });

        expect(await screen.findByRole('button', { name: 'chat.reminder.mine-title' })).toBeInTheDocument();
        expect(screen.queryByText('chat.inbox.links.more')).toBeNull();
    });

    it('is one with its whole name when there is one', async () => {
        inbox({ allowStars: true });

        expect(await screen.findByRole('button', { name: 'chat.starred.title' })).toBeInTheDocument();
        expect(screen.queryByText('chat.inbox.links.more')).toBeNull();
    });
});
