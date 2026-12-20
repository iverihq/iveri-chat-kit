import { ChatConversationKind, ChatRefusal } from '@iveri/contracts/chat';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { CONVERSATION, conversation, ME, message, ownMessage } from '../testing/fixtures.js';
import { createHarness } from '../testing/render.js';

import { ChatThread } from './ChatThread.js';

beforeAll(() => {
    Element.prototype.scrollIntoView = function scrollIntoView(): void {
        return undefined;
    };
});

afterEach(() => {
    vi.unstubAllGlobals();
});

const SENT_AT = new Date(Date.now() - 60_000).toISOString();

function threadHarness(overrides: Parameters<typeof conversation>[0] = {}): ReturnType<typeof createHarness> {
    const harness = createHarness({ allowStars: true, showWhoReacted: true });
    harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({
        body: conversation({ myLastReadSeq: 2, ...overrides }),
    }));
    harness.stub.on('GET', '/me', () => ({ body: { userId: ME, isNetwork: true } }));
    harness.stub.on('GET', '/blocks', () => ({ body: [] }));
    harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
        body: {
            hasOlder: false,
            lastSeq: 2,
            messages: [
                message({ seq: 1, body: 'On my way, see https://iveri.ge/x', sentAt: SENT_AT }),
                ownMessage({ seq: 2, body: 'Pick me up at the gate', sentAt: SENT_AT }),
            ],
        },
    }));

    return harness;
}

/** The toolbar around a message's text: its `…` menu and its quick buttons. */
function toolbarOf(text: string | RegExp): HTMLElement {
    const bubble = screen.getByText(text).closest('[data-message-id]');
    const trigger = within(bubble as HTMLElement).getByRole('button', { name: 'chat.action.more', hidden: true });

    return trigger.closest('div.absolute')!;
}

describe('a read-only conversation', () => {
    it.each([ChatRefusal.CLOSED, ChatRefusal.NOT_WRITABLE])(
        'offers no edit, reply or delete for everyone on my own message once it is %s',
        async (refusal) => {
            const harness = threadHarness({
                kind: ChatConversationKind.CONTEXT,
                canSend: false,
                refusal,
                canPinMessages: false,
            });
            render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

            const mine = await screen.findByText('Pick me up at the gate');
            fireEvent.contextMenu(mine);
            const menu = await screen.findByRole('menu');
            const labels = within(menu)
                .getAllByRole('menuitem')
                .map((item) => item.textContent);

            expect(labels).toEqual(['chat.action.copy', 'chat.action.star', 'chat.action.delete-for-me']);
            expect(
                within(toolbarOf('Pick me up at the gate')).queryByRole('button', { name: 'chat.action.reply' }),
            ).toBeNull();
        },
    );

    it('still lets me edit and delete for everyone where I may write', async () => {
        const harness = threadHarness();
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        fireEvent.contextMenu(await screen.findByText('Pick me up at the gate'));
        const menu = await screen.findByRole('menu');

        expect(within(menu).getByRole('menuitem', { name: /chat.action.edit/u })).toBeInTheDocument();
        expect(within(menu).getByRole('menuitem', { name: /chat.action.delete-for-everyone/u })).toBeInTheDocument();
    });
});

describe('a message on a screen that cannot hover', () => {
    const tap = (element: Element, pointerType = 'touch'): void => {
        fireEvent.pointerDown(element, { pointerType });
        fireEvent.pointerUp(element, { pointerType });
    };

    it('shows its toolbar on a tap, so its menu can be tapped, and hides it on a tap anywhere else', async () => {
        const harness = threadHarness();
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        const theirs = await screen.findByText(/On my way/u);
        expect(toolbarOf('Pick me up at the gate')).toHaveClass('pointer-events-none');

        tap(screen.getByText('Pick me up at the gate'));
        const toolbar = toolbarOf('Pick me up at the gate');
        expect(toolbar).not.toHaveClass('pointer-events-none');
        expect(toolbar).toHaveClass('opacity-100');

        await userEvent.click(within(toolbar).getByRole('button', { name: 'chat.action.more' }));
        expect(await screen.findByRole('menu')).toBeInTheDocument();
        await userEvent.keyboard('{Escape}');

        // A tap on another message moves the toolbar there.
        fireEvent.pointerDown(theirs, { pointerType: 'touch' });
        fireEvent.pointerUp(theirs, { pointerType: 'touch' });
        expect(toolbarOf('Pick me up at the gate')).toHaveClass('pointer-events-none');
        expect(toolbarOf(/On my way/u)).not.toHaveClass('pointer-events-none');

        // A second tap on the same message hides it again.
        tap(theirs);
        expect(toolbarOf(/On my way/u)).toHaveClass('pointer-events-none');
    });

    it('leaves a link to do what it does, and a scroll to scroll', async () => {
        const harness = threadHarness();
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        await screen.findByText(/On my way/u);
        tap(screen.getByRole('link', { name: 'https://iveri.ge/x' }));
        expect(toolbarOf(/On my way/u)).toHaveClass('pointer-events-none');

        const mine = screen.getByText('Pick me up at the gate');
        fireEvent.pointerDown(mine, { pointerType: 'touch' });
        fireEvent.pointerMove(mine, { pointerType: 'touch', movementY: 30 });
        fireEvent.pointerUp(mine, { pointerType: 'touch' });
        expect(toolbarOf('Pick me up at the gate')).toHaveClass('pointer-events-none');
    });

    it('changes nothing for a mouse, which still hovers', async () => {
        const harness = threadHarness();
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        tap(await screen.findByText('Pick me up at the gate'), 'mouse');
        expect(toolbarOf('Pick me up at the gate')).toHaveClass('pointer-events-none');
    });

    it('takes a tap for a mouse-like pointer too where the screen has no hover at all', async () => {
        vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(hover: none)', media: query }));
        const harness = threadHarness();
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        tap(await screen.findByText('Pick me up at the gate'), 'mouse');
        expect(toolbarOf('Pick me up at the gate')).not.toHaveClass('pointer-events-none');
    });
});
