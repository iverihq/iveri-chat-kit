import type { UUID } from '@iveri/contracts';
import { ChatConversationKind, ChatParticipantRole } from '@iveri/contracts/chat';
import type { ChatConversation } from '@iveri/contracts/chat';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CONVERSATION, conversation } from '../testing/fixtures.js';
import { createHarness, type TestHarness } from '../testing/render.js';

import { ChatConversationDetailsScreen } from './ChatConversationDetailsScreen.js';
import { ChatNativeProvider } from './ChatNativeProvider.js';
import { ChatThreadScreen } from './ChatThreadScreen.js';

const PATH = `/conversations/${CONVERSATION}`;
const LUKA = '99999999-9999-4999-8999-999999999999' as UUID;

function harnessFor(data: ChatConversation): TestHarness {
    const harness = createHarness({ allowJoinApproval: true });
    harness.stub.on('GET', PATH, () => ({ body: data }));
    harness.stub.on('GET', `${PATH}/messages`, () => ({ body: { hasOlder: false, lastSeq: 0, messages: [] } }));

    return harness;
}

describe('on a phone', () => {
    it('lets somebody waiting into the group', async () => {
        const group = conversation({
            kind: ChatConversationKind.GROUP,
            title: 'Saturday dinner',
            isGroup: true,
            other: null,
            myRole: ChatParticipantRole.OWNER,
            joinApproval: true,
            joinRequestCount: 1,
        });
        const harness = harnessFor(group);
        let isWaiting = true;
        harness.stub.on('GET', `${PATH}/join-requests`, () => ({
            body: isWaiting
                ? [
                      {
                          person: { ...conversation().other, userId: LUKA, displayName: 'Luka', handle: 'luka' },
                          askedAt: '2026-12-21T10:00:00.000Z',
                      },
                  ]
                : [],
        }));
        harness.stub.on('POST', `${PATH}/join-requests/${LUKA}/approve`, () => {
            isWaiting = false;

            return { body: { ...group, joinRequestCount: 0 } };
        });
        render(
            <ChatNativeProvider>
                <ChatConversationDetailsScreen conversationId={CONVERSATION} />
            </ChatNativeProvider>,
            { wrapper: harness.wrapper },
        );

        fireEvent.click(await screen.findByRole('button', { name: 'chat.group.join-approve-person {"name":"Luka"}' }));
        await waitFor(() => {
            expect(screen.queryByText('Luka')).not.toBeInTheDocument();
        });
    });

    it('names my notes and says what they are for', async () => {
        const harness = harnessFor(conversation({ title: 'Me', other: null, isSelf: true, memberCount: 1 }));
        render(
            <ChatNativeProvider>
                <ChatThreadScreen conversationId={CONVERSATION} />
            </ChatNativeProvider>,
            { wrapper: harness.wrapper },
        );

        expect(await screen.findByText('chat.self.empty-hint')).toBeInTheDocument();
        expect(screen.getByText('chat.self.subtitle')).toBeInTheDocument();
    });
});
