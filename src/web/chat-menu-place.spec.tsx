import { act, fireEvent, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ChatMenu } from './ChatMenu.js';

const items = [{ key: 'reply', label: 'Reply', onSelect: (): void => undefined }];

function renderInThread(): HTMLElement {
    render(
        <div data-testid="thread" style={{ overflowY: 'auto' }}>
            <ChatMenu label="More" items={items} />
        </div>,
    );

    return screen.getByTestId('thread');
}

describe('an open message menu while the page moves', () => {
    it('closes when the window changes size, since everything it was placed against moves at once', async () => {
        renderInThread();
        await userEvent.click(screen.getByRole('button', { name: 'More' }));
        expect(screen.getByRole('menu')).toBeInTheDocument();

        act(() => {
            window.dispatchEvent(new Event('resize'));
        });

        expect(screen.queryByRole('menu')).toBeNull();
    });

    it('stays open while its trigger is in the thread, and closes once the thread scrolls it out of sight', async () => {
        const thread = renderInThread();
        thread.getBoundingClientRect = () => ({ top: 100, bottom: 500, left: 0, right: 375 }) as DOMRect;
        const trigger = screen.getByRole('button', { name: 'More' });
        let top = 300;
        trigger.getBoundingClientRect = () => ({ top, bottom: top + 32, left: 300, right: 332 }) as DOMRect;

        await userEvent.click(trigger);
        fireEvent.scroll(thread);
        expect(screen.getByRole('menu')).toBeInTheDocument();

        top = 520;
        fireEvent.scroll(thread);
        expect(screen.queryByRole('menu')).toBeNull();
    });

    it('does not scroll the thread to its first entry, which may not be where it fits yet', async () => {
        renderInThread();
        const focus = vi.spyOn(HTMLElement.prototype, 'focus');
        await userEvent.click(screen.getByRole('button', { name: 'More' }));

        const entry = screen.getByRole('menuitem', { name: 'Reply' });
        expect(entry).toHaveFocus();
        expect(focus.mock.calls[focus.mock.contexts.indexOf(entry)]).toEqual([{ preventScroll: true }]);
        focus.mockRestore();
    });
});
