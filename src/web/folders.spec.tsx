import { render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FAMILY, folderServer, HIKING, HOME_FOLDER, WORK_FOLDER, type FolderServer } from '../testing/folder-server.js';

import { ChatInbox, type ChatInboxProps } from './ChatInbox.js';

const work = { id: WORK_FOLDER, name: 'Work', holds: [HIKING] };
const home = { id: HOME_FOLDER, name: 'Home', holds: [] };

function inbox(server: FolderServer, props: Partial<ChatInboxProps> = {}): void {
    render(<ChatInbox onSelectConversation={() => undefined} {...props} />, { wrapper: server.wrapper });
}

const row = async (): Promise<HTMLElement> => screen.findByRole('group', { name: 'chat.folders.title' });

async function openMenu(title: string): Promise<void> {
    const line = (await screen.findByText(title)).closest('li');
    if (line === null) throw new Error(`No row for ${title}`);
    await userEvent.click(within(line).getByRole('button', { name: /^chat\.inbox\.options/u }));
}

afterEach(() => {
    vi.restoreAllMocks();
});

describe('folders over the inbox', () => {
    it('are neither asked for nor offered unless the app turns them on', async () => {
        const server = folderServer({ allowFolders: false, folders: [work] });
        inbox(server);
        await openMenu('Hiking');

        expect(screen.queryByRole('menuitem', { name: 'chat.folders.file' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'chat.folders.title' })).toBeNull();
        expect(server.stub.requests.some((request) => request.path.startsWith('/me/folders'))).toBe(false);
    });

    it('are not offered over one product’s conversations', async () => {
        const server = folderServer({ folders: [work] });
        inbox(server, { product: 'hr' });
        await screen.findByText('Hiking');

        expect(screen.queryByRole('group', { name: 'chat.folders.title' })).toBeNull();
        expect(server.stub.requests.some((request) => request.path === '/me/folders')).toBe(false);
    });

    it('draw no row until there is one', async () => {
        inbox(folderServer());
        await screen.findByText('Hiking');

        expect(screen.queryByRole('group', { name: 'chat.folders.title' })).toBeNull();
        expect(screen.getByRole('button', { name: 'chat.folders.title' })).toBeInTheDocument();
    });

    it('open one, say what is unread in each, and come back to everything', async () => {
        const chosen: (string | null)[] = [];
        inbox(folderServer({ folders: [work, home] }), { onCustomFolderChange: (id) => chosen.push(id) });
        const folders = await row();

        expect(
            within(folders).getByRole('button', { name: 'chat.folders.all, chat.inbox.unread {"count":1}' }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(within(folders).getByRole('button', { name: 'Home' })).toBeInTheDocument();
        await userEvent.click(within(folders).getByRole('button', { name: 'Work, chat.inbox.unread {"count":1}' }));
        await waitFor(() => {
            expect(screen.queryByText('Family dinner')).toBeNull();
        });
        expect(await screen.findByText('Hiking')).toBeInTheDocument();

        await userEvent.click(within(folders).getByRole('button', { name: /^chat\.folders\.all/u }));
        expect(await screen.findByText('Family dinner')).toBeInTheDocument();
        expect(chosen).toEqual([WORK_FOLDER, null]);
    });

    it('show everything when the folder an address names is gone', async () => {
        const server = folderServer({ folders: [work] });
        inbox(server, { customFolderId: HOME_FOLDER });

        expect(await screen.findByText('Family dinner')).toBeInTheDocument();
        expect(within(await row()).getByRole('button', { name: /^chat\.folders\.all/u })).toHaveAttribute(
            'aria-pressed',
            'true',
        );
    });

    it('put what does not fit behind one button instead of scrolling, and say something there is unread', async () => {
        vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(200);
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ width: 80 } as DOMRect);
        inbox(folderServer({ folders: [home, work] }));
        const folders = await row();

        expect(within(folders).queryByRole('button', { name: /^Work/u })).toBeNull();
        await userEvent.click(within(folders).getByRole('button', { name: 'chat.folders.more-unread' }));
        await userEvent.click(screen.getByRole('menuitem', { name: 'Work, chat.inbox.unread {"count":1}' }));

        expect(await within(folders).findByRole('button', { name: /^Work/u })).toHaveAttribute('aria-pressed', 'true');
        expect(within(folders).queryByRole('button', { name: 'Home' })).toBeNull();
    });

    it('fit the row again when their order changes, though all of them together take as much as before', async () => {
        vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(200);
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
            return { width: this.textContent.startsWith('Home') ? 150 : 40 } as DOMRect;
        });
        inbox(folderServer({ folders: [work, home] }));
        const folders = await row();
        expect(within(folders).getByRole('button', { name: /^Work/u })).toBeInTheDocument();

        await userEvent.click(screen.getByRole('button', { name: 'chat.folders.title' }));
        const dialog = await screen.findByRole('dialog');
        await userEvent.click(
            await within(dialog).findByRole('button', { name: 'chat.folders.move-down {"name":"Work"}' }),
        );

        await waitFor(() => {
            expect(within(dialog).getAllByRole('listitem')[0]).toHaveTextContent('Home');
        });
        expect(within(folders).queryByText('Home')).toBeNull();
        expect(within(folders).queryByText('Work')).toBeNull();
    });
});

describe('what a folder holds', () => {
    it('changes only when saved, additions first', async () => {
        const server = folderServer({ folders: [work, home] });
        inbox(server);
        await openMenu('Hiking');
        await userEvent.click(screen.getByRole('menuitem', { name: 'chat.folders.file' }));
        const dialog = await screen.findByRole('dialog');
        expect(within(dialog).getByRole('checkbox', { name: 'Work' })).toBeChecked();

        await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Work' }));
        await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Home' }));
        expect(server.writes()).toEqual([]);

        await userEvent.click(within(dialog).getByRole('button', { name: 'chat.common.save' }));
        await waitFor(() => {
            expect(screen.queryByRole('dialog')).toBeNull();
        });
        expect(server.writes()).toEqual([
            `PUT /me/folders/${HOME_FOLDER}/conversations/${HIKING}`,
            `DELETE /me/folders/${WORK_FOLDER}/conversations/${HIKING}`,
        ]);
    });

    it('makes the first folder from a conversation, and says why a name is refused', async () => {
        const server = folderServer({ folders: [work] });
        inbox(server);
        await openMenu('Family dinner');
        await userEvent.click(screen.getByRole('menuitem', { name: 'chat.folders.file' }));
        await userEvent.click(await screen.findByRole('button', { name: 'chat.folders.new' }));
        const field = screen.getByRole('textbox', { name: 'chat.folders.name-label' });
        await userEvent.type(field, 'Work{Enter}');
        expect(await screen.findByRole('alert')).toHaveTextContent('chat.folders.problem.name-taken');

        await userEvent.clear(field);
        await userEvent.type(field, 'Family{Enter}');
        await waitFor(() => {
            expect(screen.queryByRole('dialog')).toBeNull();
        });
        expect(server.stub.requests.filter((request) => request.method === 'POST').at(-1)?.body).toEqual({
            name: 'Family',
            conversationId: FAMILY,
        });
        expect(await within(await row()).findByRole('button', { name: 'Family' })).toBeInTheDocument();
    });

    it('offers to fill an empty one, with what is in it ticked', async () => {
        const server = folderServer({ folders: [home] });
        inbox(server, { customFolderId: HOME_FOLDER });
        await userEvent.click(await screen.findByRole('button', { name: 'chat.folders.choose' }));
        const dialog = await screen.findByRole('dialog');
        await userEvent.click(await within(dialog).findByRole('checkbox', { name: 'Hiking' }));
        await userEvent.click(within(dialog).getByRole('button', { name: 'chat.common.save' }));

        expect(await screen.findByText('Hiking')).toBeInTheDocument();
        expect(server.writes()).toEqual([`PUT /me/folders/${HOME_FOLDER}/conversations/${HIKING}`]);
    });

    it('searches inside the open one, and everywhere on request with the same words', async () => {
        const server = folderServer({ folders: [work] });
        inbox(server, {});
        await userEvent.click(within(await row()).getByRole('button', { name: /^Work/u }));
        const field = screen.getByRole('searchbox');
        expect(field).toHaveAttribute('placeholder', 'chat.folders.search-in {"folder":"Work"}');
        await userEvent.type(field, 'dinner');

        expect(
            await screen.findByText('chat.folders.search-empty {"query":"dinner","folder":"Work"}'),
        ).toBeInTheDocument();
        await waitFor(() => {
            const asked = server.stub.requests.find((request) => request.path === '/search/messages');
            expect(asked?.query.get('folderId')).toBe(WORK_FOLDER);
        });
        await userEvent.click(screen.getByRole('button', { name: 'chat.folders.search-all' }));
        expect(await screen.findByText(/Family/u)).toBeInTheDocument();
        expect(field).toHaveValue('dinner');
    });
});

describe('arranging my folders', () => {
    const open = async (server: FolderServer): Promise<HTMLElement> => {
        inbox(server);
        await userEvent.click(await screen.findByRole('button', { name: 'chat.folders.title' }));

        return screen.findByRole('dialog');
    };

    it('makes one, goes straight to choosing for it, and opens it', async () => {
        const server = folderServer();
        const dialog = await open(server);
        expect(await within(dialog).findByText('chat.folders.empty')).toBeInTheDocument();
        await userEvent.click(within(dialog).getByRole('button', { name: 'chat.folders.new' }));
        expect(screen.getByRole('textbox', { name: 'chat.folders.name-label' })).toHaveFocus();
        await userEvent.type(screen.getByRole('textbox', { name: 'chat.folders.name-label' }), 'Trips{Enter}');
        expect(
            await screen.findByRole('heading', { name: 'chat.folders.choose-title {"name":"Trips"}' }),
        ).toBeInTheDocument();
        await userEvent.click(await screen.findByRole('checkbox', { name: 'Hiking' }));
        await userEvent.click(screen.getByRole('button', { name: 'chat.common.save' }));

        expect(await screen.findByRole('heading', { name: 'chat.folders.title' })).toBeInTheDocument();
        expect(await screen.findByText('chat.folders.count {"count":1}')).toBeInTheDocument();
        expect(within(await row()).getByRole('button', { name: /^Trips/u })).toHaveAttribute('aria-pressed', 'true');
    });

    it('orders them at once and keeps the button under the keyboard at the end', async () => {
        const server = folderServer({ folders: [work, home] });
        const dialog = await open(server);
        const down = await within(dialog).findByRole('button', { name: 'chat.folders.move-down {"name":"Work"}' });
        await userEvent.click(down);

        await waitFor(() => {
            expect(within(dialog).getAllByRole('listitem')[0]).toHaveTextContent('Home');
        });
        const last = within(dialog).getByRole('button', { name: 'chat.folders.move-down {"name":"Work"}' });
        expect(last).toHaveAttribute('aria-disabled', 'true');
        expect(last).toHaveFocus();
        await userEvent.click(last);
        expect(server.writes()).toEqual(['PUT /me/folders/order']);
    });

    it('renames and deletes one, saying its conversations stay', async () => {
        const server = folderServer({ folders: [work, home] });
        const dialog = await open(server);
        await userEvent.click(
            await within(dialog).findByRole('button', { name: 'chat.folders.rename {"name":"Work"}' }),
        );
        const field = screen.getByRole('textbox', { name: 'chat.folders.name-label' });
        expect(field).toHaveValue('Work');
        await userEvent.clear(field);
        await userEvent.type(field, 'Office{Enter}');
        await userEvent.click(await screen.findByRole('button', { name: 'chat.folders.delete {"name":"Office"}' }));
        expect(screen.getByText('chat.folders.delete-body')).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: 'chat.folders.delete-confirm' }));

        await waitFor(() => {
            expect(screen.queryByRole('button', { name: /Office/u })).toBeNull();
        });
        expect(server.writes()).toEqual([`PATCH /me/folders/${WORK_FOLDER}`, `DELETE /me/folders/${WORK_FOLDER}`]);
    });
});
