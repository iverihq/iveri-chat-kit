import {
    ChatCallDirection,
    ChatCallEndReason,
    ChatCallKind,
    ChatCallStatus,
    ChatConversationKind,
    ChatMessageKind,
    ChatParticipantRole,
} from '@iveri/contracts/chat';
import type { ChatCallHistoryEntry, ChatMessage } from '@iveri/contracts/chat';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { chatQueryKeys } from '../query/index.js';
import { CONVERSATION, conversation, message, ownMessage, uuid } from '../testing/fixtures.js';
import { createHarness, type TestHarness } from '../testing/render.js';

import { ChatCallHistory } from './ChatCallHistory.js';
import { ChatInbox } from './ChatInbox.js';
import { ChatThread } from './ChatThread.js';
import { GroupInfo } from './GroupInfo.js';

const PATH = `/conversations/${CONVERSATION}`;

beforeAll(() => {
    Element.prototype.scrollIntoView = function scrollIntoView(): void {
        return undefined;
    };
    Element.prototype.scrollTo = function scrollTo(): void {
        return undefined;
    };
});

function threadWith(messages: ChatMessage[]): TestHarness {
    const harness = createHarness();
    harness.stub.on('GET', PATH, () => ({ body: conversation({ lastSeq: messages.length }) }));
    harness.stub.on('GET', `${PATH}/messages`, () => ({
        body: { hasOlder: false, lastSeq: messages.length, messages },
    }));
    harness.stub.on('POST', `${PATH}/read`, () => ({ status: 204 }));

    return harness;
}

async function show(harness: TestHarness, messages: ChatMessage[], hasOlder = false): Promise<void> {
    await act(async () => {
        harness.queryClient.setQueryData(chatQueryKeys.messages(CONVERSATION), {
            messages,
            hasOlder,
            lastSeq: messages.at(-1)?.seq ?? 0,
        });
        // The query client tells its readers on the next turn.
        await new Promise((resolve) => setTimeout(resolve, 0));
    });
}

const item = (body: string): HTMLElement => {
    const found = screen.getByText(body).closest<HTMLElement>('[data-thread-item]');
    if (found === null) throw new Error(`No message says ${body}`);

    return found;
};

const said = (): string[] =>
    [...(document.querySelector('[data-arriving-messages]')?.children ?? [])].map((line) => line.textContent);

const FIRST = message({ seq: 1, body: 'First' });
const SECOND = ownMessage({ seq: 2, body: 'Second' });
const THIRD = message({ seq: 3, body: 'Third' });

describe('a conversation from the keyboard', () => {
    it('is one stop for Tab, at the newest message, and the arrows go to the others', async () => {
        const { wrapper } = threadWith([FIRST, SECOND, THIRD]);
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper });
        await screen.findByText('Third');

        const log = screen.getByRole('log');
        expect([...log.querySelectorAll('[data-thread-item][tabindex="0"]')]).toEqual([item('Third')]);
        const stops = within(log)
            .getAllByRole('button', { hidden: true })
            .filter((button) => button.tabIndex === 0);
        expect(stops.every((button) => item('Third').contains(button))).toBe(true);

        item('Third').focus();
        await userEvent.keyboard('{ArrowUp}');
        expect(item('Second')).toHaveFocus();
        await userEvent.keyboard('{Home}');
        expect(item('First')).toHaveFocus();
        expect(item('First')).toHaveAccessibleName(/^Nino Beridze\. First\. /u);
        await userEvent.keyboard('{ArrowUp}');
        expect(item('First')).toHaveFocus();
        await userEvent.keyboard('{End}');
        expect(item('Third')).toHaveFocus();
    });

    it('passes a link in a message without stopping at that message’s buttons', async () => {
        const user = userEvent.setup();
        const linked = message({ seq: 1, body: 'See https://example.com/map' });
        const { wrapper } = threadWith([linked, SECOND]);
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper });
        const link = await screen.findByRole('link', { name: 'https://example.com/map' });

        act(() => {
            link.focus();
        });
        await user.tab();
        expect(item('Second')).toHaveFocus();

        act(() => {
            link.focus();
        });
        await user.keyboard('{Escape}');
        expect(link.closest('[data-thread-item]')).toHaveFocus();
    });

    it('opens a message’s menu on Enter, and Escape goes back to the message', async () => {
        const { wrapper } = threadWith([FIRST]);
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper });
        await screen.findByText('First');

        item('First').focus();
        await userEvent.keyboard('{Enter}');
        expect(screen.getByRole('menuitem', { name: 'chat.action.reply' })).toHaveFocus();
        await userEvent.keyboard('{Escape}{Escape}');
        expect(item('First')).toHaveFocus();
    });

    it('answers a message and comes back to the field when the answer is called off', async () => {
        const { wrapper } = threadWith([FIRST]);
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper });
        await screen.findByText('First');

        item('First').focus();
        await userEvent.keyboard('{Enter}{Enter}');
        const field = screen.getByRole('textbox', { name: 'chat.composer.label' });
        expect(field).toHaveFocus();
        const cancel = screen.getByRole('button', { name: 'chat.composer.cancel-reply' });
        cancel.focus();
        await userEvent.keyboard('{Enter}');
        expect(field).toHaveFocus();
    });

    it('reacts, and keeps focus on the message', async () => {
        const harness = threadWith([FIRST]);
        harness.stub.on('PUT', `${PATH}/messages/${FIRST.id}/reaction`, () => ({ body: FIRST }));
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        await screen.findByText('First');

        const react = within(item('First')).getByRole('button', { name: 'chat.reaction.add', hidden: true });
        react.focus();
        await userEvent.keyboard('{Enter}{Tab}{Enter}');
        expect(react).toHaveFocus();
    });

    it('goes to the neighbour when the message in focus is deleted', async () => {
        const harness = threadWith([FIRST, SECOND, THIRD]);
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        await screen.findByText('Third');

        item('Third').focus();
        await userEvent.keyboard('{ArrowUp}');
        await show(harness, [FIRST, THIRD]);
        expect(item('Third')).toHaveFocus();
    });

    it('leaves focus alone after a click, which would hold the toolbar open', async () => {
        const harness = threadWith([FIRST, SECOND]);
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        await screen.findByText('Second');

        await userEvent.click(within(item('Second')).getByRole('button', { name: 'chat.action.more', hidden: true }));
        await show(harness, [FIRST]);
        expect(document.body).toHaveFocus();
    });
});

describe('what a screen reader is told', () => {
    it('hears a message once, and nothing that was already there', async () => {
        const harness = threadWith([FIRST]);
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        await screen.findByText('First');

        expect(screen.getByRole('log')).toHaveAttribute('aria-live', 'off');
        expect(said()).toEqual([]);

        await show(harness, [FIRST, SECOND]);
        expect(said()).toEqual([]);

        await show(harness, [FIRST, SECOND, THIRD]);
        expect(said()).toEqual(['Nino Beridze. Third']);

        const older = message({ seq: 0, body: 'Older' });
        await show(harness, [older, FIRST, SECOND, { ...THIRD, body: 'Third, corrected' }]);
        expect(said()).toEqual(['Nino Beridze. Third']);
    });

    it('hears a notice in its own words, and the last three of many', async () => {
        const harness = threadWith([FIRST]);
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        await screen.findByText('First');

        await show(harness, [
            FIRST,
            message({ seq: 2, body: 'a' }),
            message({ seq: 3, body: 'b' }),
            message({ seq: 4, body: 'c' }),
            message({ seq: 5, body: null, kind: ChatMessageKind.SYSTEM, sender: null, systemKey: 'chat.unheard-of' }),
        ]);
        expect(said()).toEqual(['Nino Beridze. b', 'Nino Beridze. c', 'chat.system.unknown']);
    });
});

describe('what the rest is called', () => {
    it('makes the name over a conversation its heading', async () => {
        const { wrapper } = threadWith([FIRST]);
        render(<ChatThread conversationId={CONVERSATION} onOpenDetails={vi.fn()} />, { wrapper });
        await screen.findByText('First');

        expect(screen.getByRole('heading', { level: 2, name: /Nino Beridze/u })).toBeInTheDocument();
    });

    it('says what a call was and when, beside whose it was', async () => {
        const harness = createHarness();
        const call: ChatCallHistoryEntry = {
            id: uuid(),
            conversationId: CONVERSATION,
            kind: ChatCallKind.VOICE,
            status: ChatCallStatus.ENDED,
            endReason: ChatCallEndReason.MISSED,
            direction: ChatCallDirection.INCOMING,
            isGroup: false,
            title: 'Nino Beridze',
            avatar: null,
            other: null,
            isMissed: true,
            durationSeconds: null,
            participantCount: 1,
            createdAt: '2025-11-21T10:00:00.000Z',
            endedAt: '2025-11-21T10:00:30.000Z',
        };
        harness.stub.on('GET', '/me/calls', () => ({ body: { nextCursor: null, calls: [call] } }));
        render(<ChatCallHistory heading={<h1>Calls</h1>} onSelectConversation={vi.fn()} />, {
            wrapper: harness.wrapper,
        });

        const row = await screen.findByRole('button', { name: /chat\.calls\.open-chat/u });
        expect(row).toHaveAccessibleDescription(/chat\.calls\.line\.missed.*2025/u);
        expect(screen.getAllByRole('heading')).toHaveLength(1);
    });
});

describe('the details from the keyboard', () => {
    it('takes focus when they open, gives it back on Escape, and keeps it after a name is not changed', async () => {
        const user = userEvent.setup();
        const harness = createHarness();
        harness.stub.on('GET', PATH, () => ({
            body: conversation({
                kind: ChatConversationKind.GROUP,
                isGroup: true,
                title: 'Hike',
                myRole: ChatParticipantRole.OWNER,
            }),
        }));
        function Panel(): React.JSX.Element {
            const [isOpen, setIsOpen] = useState(false);

            return (
                <>
                    <button type="button" onClick={() => setIsOpen(true)}>
                        Open
                    </button>
                    {isOpen && <GroupInfo conversationId={CONVERSATION} onClose={() => setIsOpen(false)} />}
                </>
            );
        }
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        await screen.findAllByText('Hike');
        render(<Panel />, { wrapper: harness.wrapper });

        await user.click(screen.getByRole('button', { name: 'Open' }));
        const panel = screen.getByRole('complementary', { name: 'chat.group.title' });
        expect(within(panel).getByRole('heading', { name: 'chat.group.title' })).toHaveFocus();

        await user.click(within(panel).getByRole('button', { name: 'chat.group.rename' }));
        await user.keyboard('{Escape}');
        expect(within(panel).getByRole('button', { name: 'chat.group.rename' })).toHaveFocus();

        await user.keyboard('{Escape}');
        expect(screen.queryByRole('complementary')).toBeNull();
        expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus();
    });
});

describe('the inbox from the keyboard', () => {
    it('hands focus to the next conversation when one goes', async () => {
        const harness = createHarness();
        const rows = ['Ana', 'Beka', 'Dato'].map((title, index) =>
            conversation({
                id: `6a4b2f0e-0000-4000-8000-00000000010${index}` as typeof CONVERSATION,
                title,
                other: null,
            }),
        );
        let held = rows;
        harness.stub.on('GET', '/conversations', () => ({ body: { nextCursor: null, conversations: held } }));
        render(<ChatInbox onSelectConversation={vi.fn()} />, { wrapper: harness.wrapper });
        const row = await screen.findByRole('button', { name: /^(?!.*chat\.inbox).*Beka/u });

        await userEvent.tab();
        row.focus();
        fireEvent.keyDown(row, { key: 'Tab' });
        held = [rows[0], rows[2]];
        await act(() => harness.queryClient.invalidateQueries());
        await waitFor(() => {
            expect(screen.queryByText('Beka')).toBeNull();
        });
        expect(document.activeElement).toHaveTextContent('Dato');
    });
});
