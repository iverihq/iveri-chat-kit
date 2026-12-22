import type { UUID } from '@iveri/contracts';
import { ChatConversationKind, ChatFolderRefusal } from '@iveri/contracts/chat';
import type { ChatConversation, ChatFolder, ChatFolders } from '@iveri/contracts/chat';

import { conversation } from './fixtures.js';
import { createHarness, type TestHarness } from './render.js';

export const HIKING = '6a4b2f0e-0000-4000-8000-000000000099' as UUID;
export const FAMILY = '6a4b2f0e-0000-4000-8000-000000000098' as UUID;
export const WORK_FOLDER = '7b000000-0000-4000-8000-000000000001' as UUID;
export const HOME_FOLDER = '7b000000-0000-4000-8000-000000000002' as UUID;

export interface FolderServer extends TestHarness {
    /** Every change asked for, as `METHOD /path`. */
    writes: () => string[];
}

/** An inbox of two groups and the folders over them, answered from what the requests changed, as chat-api would. */
export function folderServer(
    options: { allowFolders?: boolean; folders?: { id: UUID; name: string; holds: UUID[] }[] } = {},
): FolderServer {
    const harness = createHarness({ allowFolders: options.allowFolders ?? true });
    const folders = (options.folders ?? []).map((folder) => ({ ...folder, holds: new Set(folder.holds) }));
    const groups: { id: UUID; title: string; unreadCount: number }[] = [
        { id: HIKING, title: 'Hiking', unreadCount: 2 },
        { id: FAMILY, title: 'Family dinner', unreadCount: 0 },
    ];
    const summary = (group: (typeof groups)[number]): ChatConversation =>
        conversation({
            ...group,
            kind: ChatConversationKind.GROUP,
            isGroup: true,
            other: null,
            folderIds: folders.filter((folder) => folder.holds.has(group.id)).map((folder) => folder.id),
        });
    const present = (folder: (typeof folders)[number]): ChatFolder => ({
        id: folder.id,
        name: folder.name,
        conversationCount: folder.holds.size,
        unreadCount: groups.filter((group) => folder.holds.has(group.id) && group.unreadCount > 0).length,
        hasMarkedUnread: false,
    });
    const all = (): ChatFolders => ({ folders: folders.map(present), unreadCount: 1, hasMarkedUnread: false });
    const refused = (reason: ChatFolderRefusal): { status: number; body: unknown } => ({
        status: 409,
        body: { success: false, error: { code: 'CONFLICT', message: 'Refused', details: { reason } } },
    });

    harness.stub.on('GET', '/conversations', ({ query }) => {
        const wanted = folders.find((folder) => folder.id === query.get('folderId'));

        return {
            body: {
                nextCursor: null,
                conversations: groups
                    .filter((group) => wanted === undefined || wanted.holds.has(group.id))
                    .map(summary),
            },
        };
    });
    for (const group of groups) {
        harness.stub.on('GET', `/conversations/${group.id}`, () => ({ body: summary(group) }));
    }
    harness.stub.on('GET', '/search/messages', () => ({ body: [] }));
    harness.stub.on('GET', '/me/folders', () => ({ body: all() }));
    harness.stub.on('POST', '/me/folders', ({ body }) => {
        const { name, conversationId } = body as { name: string; conversationId?: UUID };
        if (folders.some((folder) => folder.name === name)) return refused(ChatFolderRefusal.NAME_TAKEN);
        const made = {
            id: `7b000000-0000-4000-8000-0000000001${String(folders.length).padStart(2, '0')}` as UUID,
            name,
            holds: new Set(conversationId === undefined ? [] : [conversationId]),
        };
        folders.push(made);

        return { status: 201, body: present(made) };
    });
    harness.stub.on('PUT', '/me/folders/order', ({ body }) => {
        const { folderIds } = body as { folderIds: UUID[] };
        folders.sort((a, b) => folderIds.indexOf(a.id) - folderIds.indexOf(b.id));

        return { body: all() };
    });
    const one = /^\/me\/folders\/([0-9a-f-]{36})$/u;
    harness.stub.on('PATCH', one, ({ path, body }) => {
        const folder = folders.find((entry) => path.endsWith(entry.id));
        if (folder === undefined) return undefined;
        folder.name = (body as { name: string }).name;

        return { body: present(folder) };
    });
    harness.stub.on('DELETE', one, ({ path }) => {
        const index = folders.findIndex((entry) => path.endsWith(entry.id));
        if (index !== -1) folders.splice(index, 1);

        return { status: 204 };
    });
    const place = /^\/me\/folders\/([0-9a-f-]{36})\/conversations\/([0-9a-f-]{36})$/u;
    for (const method of ['PUT', 'DELETE']) {
        harness.stub.on(method, place, ({ path }) => {
            const [, folderId, conversationId] = place.exec(path) ?? [];
            const holds = folders.find((entry) => entry.id === folderId)?.holds;
            if (method === 'PUT') holds?.add(conversationId as UUID);
            else holds?.delete(conversationId as UUID);

            return { status: 204 };
        });
    }

    return {
        ...harness,
        writes: () =>
            harness.stub.requests
                .filter((request) => request.method !== 'GET')
                .map((request) => `${request.method} ${request.path}`),
    };
}
