import { ChatConversationKind, ChatRefusal, ChatScheduledMessageStatus } from '@iveri/contracts/chat';
import type { ChatConversation } from '@iveri/contracts/chat';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CONVERSATION, conversation, message, scheduledMessage, sharedMedia } from '../testing/fixtures.js';
import { createHarness, type TestHarness } from '../testing/render.js';
import { toDateTimeInput } from '../util/index.js';

import { ChatConversationDetailsScreen } from './ChatConversationDetailsScreen.js';
import { ChatNativeProvider } from './ChatNativeProvider.js';
import { ChatThreadScreen } from './ChatThreadScreen.js';

const PATH = `/conversations/${CONVERSATION}`;

function harnessFor(data: ChatConversation): TestHarness {
    const harness = createHarness({ allowSharedMedia: true, allowScheduledMessages: true });
    harness.stub.on('GET', PATH, () => ({ body: data }));
    harness.stub.on('GET', `${PATH}/messages`, () => ({
        body: { hasOlder: false, lastSeq: 1, messages: [message({ seq: 1 })] },
    }));

    return harness;
}

function show(harness: TestHarness, screenElement: React.JSX.Element): void {
    render(<ChatNativeProvider>{screenElement}</ChatNativeProvider>, { wrapper: harness.wrapper });
}

describe('on a phone', () => {
    it('opens a shared photograph at its message from the conversation details', async () => {
        const harness = harnessFor(conversation());
        harness.stub.on('GET', `${PATH}/media`, () => ({
            body: { nextCursor: null, items: [sharedMedia({ seq: 9 })] },
        }));
        const opened: number[] = [];

        show(
            harness,
            <ChatConversationDetailsScreen conversationId={CONVERSATION} onOpenMessage={(seq) => opened.push(seq)} />,
        );
        fireEvent.click(await screen.findByText('chat.media.title'));
        fireEvent.click(await screen.findByRole('button', { name: /chat\.media\.photo-label/u }));
        expect(opened).toEqual([9]);
    });

    it('schedules what the field holds, moving the time a step at a time', async () => {
        const harness = harnessFor(conversation());
        harness.stub.on('POST', `${PATH}/scheduled-messages`, () => ({ status: 201, body: scheduledMessage() }));
        show(harness, <ChatThreadScreen conversationId={CONVERSATION} />);

        const field = await screen.findByLabelText('chat.composer.label');
        fireEvent.change(field, { target: { value: 'Happy birthday' } });
        fireEvent.click(await screen.findByRole('button', { name: 'chat.schedule.open' }));
        fireEvent.click(await screen.findByText('chat.schedule.preset.tomorrow'));
        fireEvent.click(screen.getByRole('button', { name: 'chat.schedule.later {"name":"chat.schedule.hour"}' }));
        fireEvent.click(screen.getByRole('button', { name: 'chat.schedule.earlier {"name":"chat.schedule.minute"}' }));
        fireEvent.click(screen.getByText('chat.schedule.confirm'));

        await waitFor(() => {
            expect(field).toHaveValue('');
        });
        const body = harness.stub.requests.find((request) => request.path.endsWith('/scheduled-messages'))?.body as {
            sendAt: string;
        };
        expect(toDateTimeInput(new Date(body.sendAt), 'Asia/Tbilisi')).toMatch(/T09:55$/u);
    });

    it('says one was not sent and why, and asks before deleting it', async () => {
        const failed = scheduledMessage({ status: ChatScheduledMessageStatus.FAILED, refusal: ChatRefusal.BLOCKED });
        const harness = harnessFor(conversation({ scheduled: { waitingCount: 0, failedCount: 1 } }));
        harness.stub.on('GET', `${PATH}/scheduled-messages`, () => ({ body: { messages: [failed] } }));
        harness.stub.on('DELETE', `/scheduled-messages/${failed.id}`, () => ({ status: 204 }));
        show(harness, <ChatThreadScreen conversationId={CONVERSATION} />);

        fireEvent.click(await screen.findByText('chat.schedule.bar-failed {"count":1}'));
        expect(await screen.findByText('chat.refusal.blocked')).toBeInTheDocument();
        fireEvent.click(screen.getByText('chat.schedule.delete'));
        expect(harness.stub.requests.some((request) => request.method === 'DELETE')).toBe(false);
        fireEvent.click(screen.getByText('chat.schedule.delete'));
        await waitFor(() => {
            expect(harness.stub.requests.some((request) => request.method === 'DELETE')).toBe(true);
        });
    });

    it('words a group I have not accepted as an invitation', async () => {
        const harness = harnessFor(
            conversation({
                kind: ChatConversationKind.GROUP,
                isGroup: true,
                title: 'Hike',
                other: null,
                isRequest: true,
                canSend: false,
                refusal: ChatRefusal.REQUEST_PENDING,
            }),
        );
        show(harness, <ChatThreadScreen conversationId={CONVERSATION} />);
        expect(await screen.findByText('chat.thread.request.group-title {"title":"Hike"}')).toBeInTheDocument();
        expect(screen.getByText('chat.thread.request.group-accept-hint')).toBeInTheDocument();
    });
});
