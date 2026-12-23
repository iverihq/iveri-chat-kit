import { ChatChecklistRefusal, ChatConversationKind, ChatReminderRefusal } from '@iveri/contracts/chat';
import type { ChatConversation, ChatMessage } from '@iveri/contracts/chat';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { beforeAll, describe, expect, it } from 'vitest';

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

import { ChatInbox } from './ChatInbox.js';
import { ChatThread } from './ChatThread.js';
import { GroupInfo } from './GroupInfo.js';

beforeAll(() => {
    Element.prototype.scrollIntoView = function scrollIntoView(): void {
        return undefined;
    };
});

const PATH = `/conversations/${CONVERSATION}`;
const direct = (overrides: Partial<ChatConversation> = {}): ChatConversation =>
    conversation({ kind: ChatConversationKind.DIRECT, ...overrides });
const refusal = (reason: string): { status: number; body: unknown } => ({
    status: 409,
    body: { success: false, error: { code: 'CONFLICT', message: 'No', details: { reason } } },
});

function harnessFor(
    data: ChatConversation,
    messages: ChatMessage[] = [message({ seq: 1 })],
    options: Parameters<typeof createHarness>[0] = { allowChecklists: true, allowReminders: true },
): TestHarness {
    const harness = createHarness(options);
    harness.stub.on('GET', PATH, () => ({ body: data }));
    harness.stub.on('GET', '/me', () => ({ body: { userId: ME, displayName: 'Me', isNetwork: true } }));
    harness.stub.on('GET', '/me/reminders', () => ({ body: { reminders: [] } }));
    harness.stub.on('GET', '/blocks', () => ({ body: [] }));
    harness.stub.on('GET', '/contacts', () => ({ body: [] }));
    harness.stub.on('GET', '/conversations', () => ({ body: { nextCursor: null, conversations: [data] } }));
    harness.stub.on('GET', `${PATH}/messages`, () => ({
        body: { hasOlder: false, lastSeq: messages.at(-1)?.seq ?? 0, messages },
    }));
    harness.stub.on('POST', `${PATH}/read`, () => ({ status: 204 }));

    return harness;
}

const thread = (harness: TestHarness): void => {
    render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
};
const sent = (harness: TestHarness, method: string, ending: string): unknown[] =>
    harness.stub.requests
        .filter((request) => request.method === method && request.path.endsWith(ending))
        .map((request) => request.body);

describe('a list in a thread', () => {
    it('is ticked at once, in my name, and says how much is done', async () => {
        const list = checklistMessage();
        const [milk, bread] = list.checklist.items;
        const harness = harnessFor(direct(), [list]);
        const ticked: ChatMessage = {
            ...list,
            checklist: {
                ...list.checklist,
                items: [{ ...milk, doneAt: new Date().toISOString(), doneByName: 'Me' }, bread],
            },
        };
        harness.stub.on('PUT', `/messages/${list.id}/checklist/items/${milk.id}/done`, () => ({ body: ticked }));
        thread(harness);

        const box = await screen.findByRole('checkbox', { name: /^Milk/u });
        expect(box).not.toBeChecked();
        expect(screen.getByRole('checkbox', { name: /^Bread/u })).toBeChecked();
        expect(screen.getByText('chat.checklist.progress {"done":"1","total":"2"}')).toBeInTheDocument();
        await userEvent.click(box);
        expect(screen.getByRole('checkbox', { name: /^Milk/u })).toBeChecked();
        expect(await screen.findByText('chat.checklist.progress {"done":"2","total":"2"}')).toBeInTheDocument();
        await waitFor(() => {
            expect(sent(harness, 'PUT', '/done')).toHaveLength(1);
        });
    });

    it('puts back only the tick that was refused', async () => {
        const list = checklistMessage();
        const [milk, bread] = list.checklist.items;
        const harness = harnessFor(direct(), [list]);
        harness.stub.on('PUT', `/messages/${list.id}/checklist/items/${milk.id}/done`, () => ({ status: 500 }));
        thread(harness);

        await userEvent.click(await screen.findByRole('checkbox', { name: /^Milk/u }));
        expect(await screen.findByRole('alert')).toBeInTheDocument();
        await waitFor(() => {
            expect(screen.getByRole('checkbox', { name: /^Milk/u })).not.toBeChecked();
        });
        expect(screen.getByRole('checkbox', { name: new RegExp(`^${bread.text}`, 'u') })).toBeChecked();
    });

    it('is added to, keeping the words when it is full', async () => {
        const list = checklistMessage();
        const harness = harnessFor(direct(), [list]);
        let isFull = true;
        harness.stub.on('POST', `/messages/${list.id}/checklist/items`, () =>
            isFull
                ? refusal(ChatChecklistRefusal.FULL)
                : {
                      body: {
                          ...list,
                          checklist: {
                              ...list.checklist,
                              items: [...list.checklist.items, checklistItem({ text: 'Eggs', addedByName: 'Me' })],
                          },
                      },
                  },
        );
        thread(harness);

        const field = await screen.findByRole('textbox', { name: 'chat.checklist.add' });
        await userEvent.type(field, 'Eggs{Enter}');
        expect(await screen.findByRole('alert')).toHaveTextContent('chat.checklist.problem.full');
        expect(field).toHaveValue('Eggs');
        isFull = false;
        await userEvent.type(field, '{Enter}');
        expect(await screen.findByRole('checkbox', { name: /^Eggs/u })).toBeInTheDocument();
        expect(screen.getByText('chat.checklist.added-by {"name":"Me"}')).toBeInTheDocument();
        expect(field).toHaveValue('');
        // The same thing tried twice carries one id, so a lost answer cannot add it twice.
        const ids = sent(harness, 'POST', '/checklist/items').map(
            (body) => (body as { items: { id: string }[] }).items[0].id,
        );
        expect(ids).toHaveLength(2);
        expect(new Set(ids).size).toBe(1);
    });

    it('offers taking off only what I may, and nothing in a conversation I cannot write in', async () => {
        const mine = checklistMessage({
            items: [checklistItem({ canRemove: true }), checklistItem({ text: 'Bread' })],
        });
        const closed = checklistMessage(
            { items: [checklistItem({ text: 'Tent', canRemove: true })], canChange: false },
            { seq: 2, body: 'Packing' },
        );
        const harness = harnessFor(direct(), [mine, closed]);
        harness.stub.on('DELETE', `/messages/${mine.id}/checklist/items/${mine.checklist.items[0].id}`, () => ({
            body: { ...mine, checklist: { ...mine.checklist, items: [mine.checklist.items[1]] } },
        }));
        thread(harness);

        const remove = await screen.findAllByRole('button', { name: /chat\.checklist\.remove/u });
        expect(remove).toHaveLength(1);
        expect(screen.getByRole('checkbox', { name: /^Tent/u })).toBeDisabled();
        expect(screen.getAllByRole('textbox', { name: 'chat.checklist.add' })).toHaveLength(1);
        await userEvent.click(remove[0]);
        await waitFor(() => {
            expect(screen.queryByRole('checkbox', { name: /^Milk/u })).not.toBeInTheDocument();
        });
    });
});

describe('writing a list', () => {
    const open = async (harness: TestHarness): Promise<HTMLElement> => {
        thread(harness);
        await userEvent.click(await screen.findByRole('button', { name: 'chat.composer.attach' }));
        await userEvent.click(await screen.findByRole('menuitem', { name: 'chat.composer.attach-checklist' }));

        return screen.findByRole('dialog');
    };

    it('goes from row to row with Enter, and pasted lines become rows', async () => {
        const harness = harnessFor(direct());
        harness.stub.on('POST', `${PATH}/messages`, () => ({ status: 201, body: checklistMessage({}, { seq: 2 }) }));
        const dialog = await open(harness);
        const row = (number: number): HTMLElement =>
            within(dialog).getByRole('textbox', { name: `chat.checklist.create.item {"number":${number}}` });

        await userEvent.click(within(dialog).getByRole('button', { name: 'chat.checklist.create.send' }));
        expect(within(dialog).getByRole('alert')).toHaveTextContent('chat.checklist.problem.name');
        await userEvent.type(within(dialog).getByLabelText('chat.checklist.create.name'), 'Shopping');
        await userEvent.type(row(1), 'Milk{Enter}Bread');
        expect(row(2)).toHaveValue('Bread');
        fireEvent.paste(row(3), { clipboardData: { getData: () => 'Eggs\n\nTea\n' } });
        await userEvent.click(within(dialog).getByRole('button', { name: 'chat.checklist.create.send' }));

        await waitFor(() => {
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });
        expect(sent(harness, 'POST', '/messages')).toEqual([
            {
                clientMessageId: expect.any(String) as string,
                checklist: { title: 'Shopping', items: ['Milk', 'Bread', 'Eggs', 'Tea'] },
            },
        ]);
    });

    it('is not offered in a product’s conversation, nor without the option', async () => {
        for (const [data, allowChecklists] of [
            [direct({ kind: ChatConversationKind.CONTEXT }), true],
            [direct(), false],
        ] as const) {
            const harness = harnessFor(data, undefined, { allowChecklists, allowReminders: allowChecklists });
            const view = render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
            await screen.findByText('Message 1');
            const attach = screen.queryByRole('button', { name: 'chat.composer.attach' });
            if (attach !== null) await userEvent.click(attach);
            expect(screen.queryByText('chat.composer.attach-checklist')).not.toBeInTheDocument();
            view.unmount();
        }
    });
});

it('lists a conversation’s lists in its details and opens one', async () => {
    const harness = harnessFor(direct());
    harness.stub.on('GET', `${PATH}/checklists`, () => ({
        body: {
            checklists: [
                {
                    messageId: message().id,
                    seq: 7,
                    title: 'Shopping',
                    itemCount: 5,
                    doneCount: 2,
                    senderName: 'Nino',
                    sentAt: new Date().toISOString(),
                },
            ],
        },
    }));
    const opened: number[] = [];
    render(
        <GroupInfo
            conversationId={CONVERSATION}
            onClose={() => undefined}
            onOpenMessage={(seq) => {
                opened.push(seq);
            }}
        />,
        { wrapper: harness.wrapper },
    );

    await userEvent.click(await screen.findByRole('button', { name: /Shopping.*"done":"2","total":"5"/u }));
    expect(opened).toEqual([7]);
});

describe('being reminded about a message', () => {
    it('is chosen from its menu, marked on it and taken away again', async () => {
        const about = message({ seq: 1, body: 'Call the plumber' });
        const harness = harnessFor(direct(), [about]);
        harness.stub.on('PUT', `/messages/${about.id}/reminder`, (request) => ({
            body: { ...about, remindAt: (request.body as { remindAt: string }).remindAt },
        }));
        harness.stub.on('DELETE', `/messages/${about.id}/reminder`, () => ({ body: { ...about, remindAt: null } }));
        thread(harness);

        const menu = async (item: string): Promise<void> => {
            await userEvent.click(await screen.findByRole('button', { name: 'chat.action.more' }));
            await userEvent.click(await screen.findByRole('menuitem', { name: item }));
        };
        await menu('chat.action.remind');
        const dialog = await screen.findByRole('dialog');
        expect(within(dialog).getByText('Call the plumber')).toBeInTheDocument();
        await userEvent.click(within(dialog).getByRole('button', { name: 'chat.reminder.confirm' }));
        expect(within(dialog).getByRole('alert')).toHaveTextContent('chat.schedule.problem.missing');
        await userEvent.click(within(dialog).getByRole('button', { name: /preset\.three-hours/u }));
        await userEvent.click(within(dialog).getByRole('button', { name: 'chat.reminder.confirm' }));

        expect(await screen.findByRole('img', { name: /chat\.message\.reminder/u })).toBeInTheDocument();
        const [{ remindAt }] = sent(harness, 'PUT', '/reminder') as { remindAt: string }[];
        expect(Math.abs(new Date(remindAt).getTime() - Date.now() - 3 * 3_600_000)).toBeLessThan(120_000);

        await menu('chat.action.change-reminder');
        await userEvent.click(await screen.findByRole('button', { name: 'chat.reminder.remove' }));
        await waitFor(() => {
            expect(screen.queryByRole('img', { name: /chat\.message\.reminder/u })).not.toBeInTheDocument();
        });
    });

    it('stands over my conversations when due, and ends when I say it is done', async () => {
        const due = reminder({ remindAt: new Date(Date.now() - 60_000).toISOString(), isDue: true });
        const later = reminder({ excerpt: 'Buy tickets' });
        const harness = harnessFor(direct());
        let mine = [due, later];
        harness.stub.on('GET', '/me/reminders', () => ({ body: { reminders: mine } }));
        harness.stub.on('DELETE', `/messages/${due.messageId}/reminder`, () => {
            mine = [later];

            return { body: message({ id: due.messageId }) };
        });
        const opened: unknown[] = [];
        render(<ChatInbox onSelectConversation={(...args) => opened.push(args)} />, { wrapper: harness.wrapper });

        await userEvent.click(await screen.findByRole('button', { name: /chat\.reminder\.due/u }));
        expect(await screen.findByText(/Buy tickets/u)).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: /Call the plumber/u }));
        expect(opened).toEqual([[CONVERSATION, { seq: due.seq }]]);
        // Opening it ended nothing.
        await userEvent.click(screen.getByRole('button', { name: 'chat.reminder.done' }));
        await waitFor(() => {
            expect(screen.queryByText(/Call the plumber/u)).not.toBeInTheDocument();
        });
        await userEvent.click(screen.getByRole('button', { name: 'chat.starred.back' }));
        expect(screen.queryByText(/chat\.reminder\.due/u)).not.toBeInTheDocument();
    });

    it('says when I have as many as fit', async () => {
        const about = message({ seq: 1 });
        const harness = harnessFor(direct(), [about]);
        harness.stub.on('PUT', `/messages/${about.id}/reminder`, () => refusal(ChatReminderRefusal.LIMIT));
        thread(harness);
        await userEvent.click(await screen.findByRole('button', { name: 'chat.action.more' }));
        await userEvent.click(await screen.findByRole('menuitem', { name: 'chat.action.remind' }));
        await userEvent.click(await screen.findByRole('button', { name: /preset\.hour/u }));
        await userEvent.click(screen.getByRole('button', { name: 'chat.reminder.confirm' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('chat.reminder.limit');
    });

    it('is asked for by nobody without the option, nor in one product’s inbox', async () => {
        for (const [allowReminders, product] of [
            [false, undefined],
            [true, 'social'],
        ] as const) {
            const harness = harnessFor(direct(), undefined, { allowReminders });
            const view = render(<ChatInbox product={product} onSelectConversation={() => undefined} />, {
                wrapper: harness.wrapper,
            });
            await waitFor(() => {
                expect(harness.stub.requests.some((request) => request.path.startsWith('/conversations'))).toBe(true);
            });
            expect(screen.queryByRole('button', { name: 'chat.reminder.mine-title' })).not.toBeInTheDocument();
            expect(harness.stub.requests.some((request) => request.path === '/me/reminders')).toBe(false);
            view.unmount();
        }
    });
});
