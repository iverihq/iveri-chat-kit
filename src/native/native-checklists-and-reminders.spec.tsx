import { ChatConversationKind } from '@iveri/contracts/chat';
import type { ChatConversation, ChatMessage } from '@iveri/contracts/chat';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
    checklistItem,
    checklistMessage,
    CONVERSATION,
    conversation,
    ME,
    message,
    reminder,
} from '../testing/fixtures.js';
import { createHarness, type TestHarness } from '../testing/render.js';

import { ChatInboxScreen } from './ChatInboxScreen.js';
import { ChatNativeProvider } from './ChatNativeProvider.js';
import { ChatThreadScreen } from './ChatThreadScreen.js';

const PATH = `/conversations/${CONVERSATION}`;

function harnessFor(
    messages: ChatMessage[] = [message({ seq: 1 })],
    data: ChatConversation = conversation({ kind: ChatConversationKind.DIRECT }),
    options: Parameters<typeof createHarness>[0] = {},
): TestHarness {
    const harness = createHarness({ allowChecklists: true, allowReminders: true, ...options });
    harness.stub.on('GET', PATH, () => ({ body: data }));
    harness.stub.on('GET', '/me', () => ({ body: { userId: ME, displayName: 'Me', isNetwork: true } }));
    harness.stub.on('GET', '/me/reminders', () => ({ body: { reminders: [] } }));
    harness.stub.on('GET', '/conversations', () => ({ body: { nextCursor: null, conversations: [data] } }));
    harness.stub.on('GET', `${PATH}/messages`, () => ({
        body: { hasOlder: false, lastSeq: messages.at(-1)?.seq ?? 0, messages },
    }));

    return harness;
}

function show(harness: TestHarness, screenElement: React.JSX.Element): void {
    render(<ChatNativeProvider>{screenElement}</ChatNativeProvider>, { wrapper: harness.wrapper });
}

describe('lists on a phone', () => {
    it('are ticked in place and added to in a sheet that stays open', async () => {
        const list = checklistMessage();
        const milk = list.checklist.items[0];
        const harness = harnessFor([list]);
        harness.stub.on('PUT', `/messages/${list.id}/checklist/items/${milk.id}/done`, () => ({
            body: {
                ...list,
                checklist: {
                    ...list.checklist,
                    items: [{ ...milk, doneAt: new Date().toISOString(), doneByName: 'Me' }, list.checklist.items[1]],
                },
            },
        }));
        harness.stub.on('POST', `/messages/${list.id}/checklist/items`, () => ({
            body: {
                ...list,
                checklist: { ...list.checklist, items: [...list.checklist.items, checklistItem({ text: 'Eggs' })] },
            },
        }));
        show(harness, <ChatThreadScreen conversationId={CONVERSATION} />);

        fireEvent.click(await screen.findByRole('checkbox', { name: 'Milk' }));
        await waitFor(() => {
            expect(screen.getByRole('checkbox', { name: 'Milk' })).toHaveAttribute('aria-checked', 'true');
        });

        fireEvent.click(screen.getByText('chat.checklist.add'));
        const field = await screen.findByRole('textbox', { name: 'chat.checklist.add' });
        fireEvent.change(field, { target: { value: 'Eggs' } });
        fireEvent.click(screen.getByText('chat.checklist.create.add-item'));
        expect(await screen.findByRole('checkbox', { name: 'Eggs' })).toBeInTheDocument();
        await waitFor(() => {
            expect(screen.getByRole('textbox', { name: 'chat.checklist.add' })).toHaveValue('');
        });
    });

    it('are written from the composer', async () => {
        const harness = harnessFor();
        harness.stub.on('POST', `${PATH}/messages`, () => ({ status: 201, body: checklistMessage({}, { seq: 2 }) }));
        show(harness, <ChatThreadScreen conversationId={CONVERSATION} />);

        fireEvent.click(await screen.findByRole('button', { name: 'chat.composer.attach-checklist' }));
        fireEvent.click(await screen.findByText('chat.checklist.create.send'));
        expect(await screen.findByText('chat.checklist.problem.name')).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText('chat.checklist.create.name'), { target: { value: 'Shopping' } });
        fireEvent.change(screen.getByLabelText('chat.checklist.create.item {"number":1}'), {
            target: { value: 'Milk' },
        });
        fireEvent.click(screen.getByText('chat.checklist.create.send'));
        await waitFor(() => {
            expect(harness.stub.requests.find((request) => request.method === 'POST')?.body).toMatchObject({
                checklist: { title: 'Shopping', items: ['Milk'] },
            });
        });
    });

    it('share one button with polls and events in a group, where the row has no room for three', async () => {
        const group = conversation({ kind: ChatConversationKind.GROUP, isGroup: true, title: 'Hiking', other: null });
        show(
            harnessFor(undefined, group, { allowEvents: true }),
            <ChatThreadScreen conversationId={CONVERSATION} allowPolls />,
        );

        fireEvent.click(await screen.findByRole('button', { name: 'chat.composer.attach' }));
        for (const label of ['attach-poll', 'attach-event', 'attach-checklist']) {
            expect(screen.getByText(`chat.composer.${label}`)).toBeInTheDocument();
        }
        fireEvent.click(screen.getByText('chat.composer.attach-checklist'));
        expect(await screen.findByText('chat.checklist.create.title')).toBeInTheDocument();
        expect(screen.queryByText('chat.composer.attach-poll')).not.toBeInTheDocument();
    });
});

describe('reminders on a phone', () => {
    it('are set from a message’s sheet and marked on it', async () => {
        const about = message({ seq: 1, body: 'Call the plumber' });
        const harness = harnessFor([about]);
        harness.stub.on('PUT', `/messages/${about.id}/reminder`, (request) => ({
            body: { ...about, remindAt: (request.body as { remindAt: string }).remindAt },
        }));
        show(harness, <ChatThreadScreen conversationId={CONVERSATION} />);

        fireEvent.click(await screen.findByRole('button', { name: /chat\.message\.label/u }));
        fireEvent.click(await screen.findByText('chat.action.remind'));
        fireEvent.click(await screen.findByText('chat.reminder.preset.hour'));
        fireEvent.click(screen.getByText('chat.reminder.confirm'));
        expect(await screen.findByLabelText(/chat\.message\.reminder/u)).toBeInTheDocument();
        const { remindAt } = harness.stub.requests.find((request) => request.method === 'PUT')?.body as {
            remindAt: string;
        };
        expect(Math.abs(new Date(remindAt).getTime() - Date.now() - 3_600_000)).toBeLessThan(60_000);
    });

    it('stand over the inbox when due, and are done or put off', async () => {
        const due = reminder({ remindAt: new Date(Date.now() - 60_000).toISOString(), isDue: true });
        const harness = harnessFor();
        let mine = [due];
        harness.stub.on('GET', '/me/reminders', () => ({ body: { reminders: mine } }));
        harness.stub.on('DELETE', `/messages/${due.messageId}/reminder`, () => {
            mine = [];

            return { body: message({ id: due.messageId }) };
        });
        show(harness, <ChatInboxScreen onSelectConversation={() => undefined} />);

        fireEvent.click(await screen.findByText('chat.reminder.due {"count":1}'));
        expect(await screen.findByText('chat.reminder.put-off')).toBeInTheDocument();
        fireEvent.click(screen.getByText('chat.reminder.done'));
        expect(await screen.findByText('chat.reminder.mine-empty')).toBeInTheDocument();
    });
});
