import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { folderServer, HIKING, HOME_FOLDER, WORK_FOLDER, type FolderServer } from '../testing/folder-server.js';

import { ChatConversationDetailsScreen } from './ChatConversationDetailsScreen.js';
import { ChatInboxScreen } from './ChatInboxScreen.js';
import { ChatNativeProvider } from './ChatNativeProvider.js';

const work = { id: WORK_FOLDER, name: 'Work', holds: [HIKING] };
const home = { id: HOME_FOLDER, name: 'Home', holds: [] };

function inbox(server: FolderServer): void {
    render(
        <ChatNativeProvider>
            <ChatInboxScreen onSelectConversation={() => undefined} />
        </ChatNativeProvider>,
        { wrapper: server.wrapper },
    );
}

/** Lays the row out as a phone would: `react-native-web` keeps the handler on the node, and jsdom measures nothing. */
function layOut(available: number, width: number): void {
    const row = screen.getByLabelText('chat.folders.title').parentElement;
    if (row === null) throw new Error('No folder row');
    const fire = (node: Element, size: number): void => {
        const handler = Reflect.get(node, '__reactLayoutHandler') as ((event: unknown) => void) | undefined;
        handler?.({ nativeEvent: { layout: { x: 0, y: 0, width: size, height: 34 } } });
    };
    act(() => {
        fire(row, available);
        const entries = [...(row.lastElementChild?.children ?? [])];
        // The last is the button for the rest, which is short.
        for (const entry of entries) fire(entry, entry === entries.at(-1) ? 40 : width);
    });
}

describe('folders on a phone', () => {
    it('are neither asked for nor offered unless the app turns them on', async () => {
        const server = folderServer({ allowFolders: false, folders: [work] });
        inbox(server);
        await screen.findByText('Hiking');

        expect(screen.queryByText('chat.folders.title')).toBeNull();
        expect(server.stub.requests.some((request) => request.path.startsWith('/me/folders'))).toBe(false);
    });

    it('fit what they can on one line and list the rest in a sheet', async () => {
        inbox(folderServer({ folders: [home, work] }));
        const row = await screen.findByLabelText('chat.folders.title');
        layOut(230, 80);

        expect(within(row).getByRole('button', { name: 'Home' })).toBeInTheDocument();
        expect(within(row).queryByRole('button', { name: /^Work/u })).toBeNull();
        fireEvent.click(within(row).getByRole('button', { name: 'chat.folders.more-unread' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Work, chat.inbox.unread {"count":1}' }));

        await waitFor(() => {
            expect(screen.queryByText('Family dinner')).toBeNull();
        });
        expect(await screen.findByText('Hiking')).toBeInTheDocument();
    });

    it('takes a conversation in and out from its row, in one save', async () => {
        const server = folderServer({ folders: [work, home] });
        inbox(server);
        fireEvent.mouseDown(await screen.findByText('Hiking'), { button: 0, buttons: 1 });
        fireEvent.click(await screen.findByText('chat.folders.file', {}, { timeout: 2000 }));
        expect(await screen.findByRole('checkbox', { name: /Work/u })).toBeChecked();
        fireEvent.click(screen.getByRole('checkbox', { name: /Work/u }));
        fireEvent.click(screen.getByRole('checkbox', { name: /Home/u }));
        fireEvent.click(screen.getByText('chat.common.save'));

        await waitFor(() => {
            expect(server.writes()).toEqual([
                `PUT /me/folders/${HOME_FOLDER}/conversations/${HIKING}`,
                `DELETE /me/folders/${WORK_FOLDER}/conversations/${HIKING}`,
            ]);
        });
    });

    it('makes one, chooses for it and deletes it', async () => {
        const server = folderServer();
        inbox(server);
        fireEvent.click(await screen.findByText('chat.folders.title'));
        fireEvent.click(await screen.findByText('chat.folders.new'));
        fireEvent.change(screen.getByLabelText('chat.folders.name-label'), { target: { value: 'Trips' } });
        fireEvent.click(screen.getByText('chat.folders.make'));
        fireEvent.click(await screen.findByRole('checkbox', { name: /Hiking/u }));
        fireEvent.click(screen.getByText('chat.common.save'));

        expect(await screen.findByText('chat.folders.count {"count":1}')).toBeInTheDocument();
        fireEvent.click(screen.getByLabelText('chat.folders.delete {"name":"Trips"}'));
        fireEvent.click(screen.getByText('chat.folders.delete-confirm'));
        expect(await screen.findByText('chat.folders.empty')).toBeInTheDocument();
    });

    it('are chosen from a conversation’s details as well', async () => {
        const server = folderServer({ folders: [work] });
        render(
            <ChatNativeProvider>
                <ChatConversationDetailsScreen conversationId={HIKING} />
            </ChatNativeProvider>,
            { wrapper: server.wrapper },
        );
        fireEvent.click(await screen.findByText('chat.folders.file'));

        expect(await screen.findByRole('checkbox', { name: /Work/u })).toBeChecked();
    });
});
