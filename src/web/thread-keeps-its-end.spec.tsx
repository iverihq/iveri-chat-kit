import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CONVERSATION, conversation, message } from '../testing/fixtures.js';
import { createHarness } from '../testing/render.js';

import { ChatThread } from './ChatThread.js';

const PATH = `/conversations/${CONVERSATION}`;

/** jsdom lays nothing out, so the thread's own size changes are told by hand. */
function stubResizes(): (element: Element) => void {
    const observed = new Map<Element, () => void>();
    vi.stubGlobal(
        'ResizeObserver',
        class {
            private readonly onResize: () => void;

            constructor(onResize: () => void) {
                this.onResize = onResize;
            }

            observe(element: Element): void {
                observed.set(element, this.onResize);
            }

            unobserve(element: Element): void {
                observed.delete(element);
            }

            disconnect(): void {
                return undefined;
            }
        },
    );

    return (element) => {
        act(() => {
            observed.get(element)?.();
        });
    };
}

async function openThread(): Promise<HTMLElement> {
    const { stub, wrapper } = createHarness();
    stub.on('GET', PATH, () => ({ body: conversation({ lastSeq: 1 }) }));
    stub.on('GET', `${PATH}/messages`, () => ({
        body: { hasOlder: false, lastSeq: 1, messages: [message({ seq: 1, body: 'Meet at nine' })] },
    }));
    stub.on('POST', `${PATH}/read`, () => ({ status: 204 }));
    render(<ChatThread conversationId={CONVERSATION} />, { wrapper });
    const log = await screen.findByRole('log');
    await within(log).findByText('Meet at nine');
    Object.defineProperty(log, 'clientHeight', { value: 500, configurable: true });
    Object.defineProperty(log, 'scrollHeight', { value: 2000, configurable: true });

    return log;
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('a thread whose height changes', () => {
    it('keeps the newest message in view for a reader who was at the end', async () => {
        const resize = stubResizes();
        const log = await openThread();
        log.scrollTop = 1500;
        fireEvent.scroll(log);
        resize(log);

        expect(log.scrollTop).toBe(2000);
    });

    it('leaves a reader who had gone up where they were', async () => {
        const resize = stubResizes();
        const log = await openThread();
        log.scrollTop = 400;
        fireEvent.scroll(log);
        resize(log);

        expect(log.scrollTop).toBe(400);
    });
});
