import { ChatConversationKind } from '@iveri/contracts/chat';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { conversation, ME, participant } from '../testing/fixtures.js';
import { createHarness } from '../testing/render.js';

import { ThreadHeader } from './ThreadHeader.js';

const JOB_TITLE = 'პროდუქტის დიზაინერი და მომხმარებლის კვლევის ხელმძღვანელი';

describe('a thread header beside a product label', () => {
    it('lets a long label give way before the name, and keeps the whole label in its title', async () => {
        const harness = createHarness();
        harness.stub.on('GET', '/me', () => ({ body: { userId: ME, isNetwork: false } }));

        render(
            <ThreadHeader
                conversation={conversation({
                    kind: ChatConversationKind.CONTEXT,
                    title: 'chat.title.hr-direct',
                    other: null,
                    context: { product: 'hr', type: 'direct', id: 'pair-1', link: null },
                    participants: [
                        participant({ userId: ME, displayName: 'Me', isMe: true }),
                        participant({ displayName: 'Ana Beridze', label: JOB_TITLE }),
                    ],
                })}
            />,
            { wrapper: harness.wrapper },
        );

        const name = await screen.findByText('Ana Beridze');
        const badge = screen.getByText(JOB_TITLE);

        // The name keeps the whole row or 7.5rem, whichever is less; the badge shrinks a hundred times faster, is cut
        // with an ellipsis, never takes more than about half the row nor less than 3.5rem, and is not drawn at all in a
        // row narrower than both (the row is the container it asks), so it never shows as a sliver of its padding.
        expect(name).toHaveClass('min-w-[min(100%,7.5rem)]');
        expect(badge).toHaveClass('shrink-[100]', 'truncate', 'max-w-[45%]', 'min-w-[3.5rem]', '@max-[11.5rem]:hidden');
        expect(badge).not.toHaveClass('shrink-0', 'min-w-0');
        expect(badge.parentElement).toHaveClass('@container', 'overflow-hidden');
        expect(badge).toHaveAttribute('title', JOB_TITLE);
    });
});
