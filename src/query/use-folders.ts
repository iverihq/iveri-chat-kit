import type { Maybe, UUID } from '@iveri/contracts';
import type { ChatFolder, ChatFolders, CreateChatFolderRequest, UpdateChatFolderRequest } from '@iveri/contracts/chat';
import {
    useMutation,
    useQuery,
    useQueryClient,
    type UseMutationResult,
    type UseQueryResult,
} from '@tanstack/react-query';

import type { ChatApiError } from '../client/index.js';
import { useChatContext, useChatRealtimeStatus } from '../provider/index.js';
import { inboxPollInterval } from '../realtime/index.js';

import { invalidateInboxes } from './cache.js';
import { chatQueryKeys } from './query-keys.js';

/**
 * My own folders in my order, each with how many conversations it shows and what is unread in them, and what is unread
 * in the whole inbox. Asked for only with `allowFolders`. Kept fresh as the inbox is.
 */
export function useFolders(options: { enabled?: boolean } = {}): UseQueryResult<ChatFolders, ChatApiError> {
    const { client, allowFolders, currentUserId } = useChatContext();
    const status = useChatRealtimeStatus();

    return useQuery<ChatFolders, ChatApiError>({
        queryKey: chatQueryKeys.folders(),
        queryFn: ({ signal }) => client.listFolders({ signal }),
        enabled: allowFolders && currentUserId !== null && options.enabled !== false,
        refetchInterval: inboxPollInterval(status),
    });
}

/** Makes a folder at the end of my list, with one conversation already in it when `conversationId` names one. */
export function useCreateFolder(): UseMutationResult<ChatFolder, ChatApiError, CreateChatFolderRequest> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();

    return useMutation<ChatFolder, ChatApiError, CreateChatFolderRequest>({
        mutationFn: (body) => client.createFolder(body),
        // Held at once, so what opens next (choosing its conversations) finds it before the list is read again.
        onSuccess: (folder) => {
            queryClient.setQueryData<ChatFolders>(chatQueryKeys.folders(), (data) =>
                data === undefined || data.folders.some((entry) => entry.id === folder.id)
                    ? data
                    : { ...data, folders: [...data.folders, folder] },
            );
        },
        onSettled: () => {
            void invalidateInboxes(queryClient);
        },
    });
}

export interface RenameChatFolderInput extends UpdateChatFolderRequest {
    folderId: UUID;
}

export function useRenameFolder(): UseMutationResult<ChatFolder, ChatApiError, RenameChatFolderInput> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();

    return useMutation<ChatFolder, ChatApiError, RenameChatFolderInput>({
        mutationFn: ({ folderId, name }) => client.renameFolder(folderId, { name }),
        onSettled: () => queryClient.invalidateQueries({ queryKey: chatQueryKeys.folders() }),
    });
}

/** Deletes a folder. Its conversations stay in my inbox and in my other folders. */
export function useDeleteFolder(): UseMutationResult<void, ChatApiError, UUID> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();

    return useMutation<void, ChatApiError, UUID>({
        mutationFn: (folderId) => client.deleteFolder(folderId),
        // Awaited, so whoever was looking at the folder is back in the whole inbox when the question closes.
        onSettled: () => invalidateInboxes(queryClient),
    });
}

interface OrderRollback {
    previous: Maybe<ChatFolders>;
}

/** Puts my folders in this order, at once; the server's answer, or a refusal, settles it. */
export function useOrderFolders(): UseMutationResult<ChatFolders, ChatApiError, UUID[], OrderRollback> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();
    const key = chatQueryKeys.folders();

    return useMutation<ChatFolders, ChatApiError, UUID[], OrderRollback>({
        mutationFn: (folderIds) => client.orderFolders({ folderIds }),
        // One at a time: two quick presses must reach the server in the order they were made.
        scope: { id: 'iveri-chat-folder-order' },
        onMutate: async (folderIds) => {
            await queryClient.cancelQueries({ queryKey: key });
            const previous = queryClient.getQueryData<ChatFolders>(key);
            if (previous !== undefined) {
                const place = new Map(folderIds.map((id, index) => [id, index]));
                queryClient.setQueryData<ChatFolders>(key, {
                    ...previous,
                    folders: [...previous.folders].sort(
                        (a, b) => (place.get(a.id) ?? folderIds.length) - (place.get(b.id) ?? folderIds.length),
                    ),
                });
            }

            return { previous };
        },
        onError: (_error, _folderIds, rollback) => {
            if (rollback?.previous !== undefined) queryClient.setQueryData(key, rollback.previous);
        },
        onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
    });
}

export interface ChatFolderChange {
    folderId: UUID;
    conversationId: UUID;
    /** False takes it out. */
    isIn: boolean;
}

/**
 * Puts conversations in folders and takes them out, one request each, additions first: only an addition can be refused
 * (a full folder), and then nothing has been taken out yet. What went through stays, and saving again repeats nothing,
 * since putting in and taking out are each the same done twice. Everything is read again once, at the end.
 */
export function useChangeFolders(): UseMutationResult<void, ChatApiError, ChatFolderChange[]> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();

    return useMutation<void, ChatApiError, ChatFolderChange[]>({
        mutationFn: async (changes) => {
            for (const change of [...changes].sort((a, b) => Number(b.isIn) - Number(a.isIn))) {
                if (change.isIn) await client.addToFolder(change.folderId, change.conversationId);
                else await client.removeFromFolder(change.folderId, change.conversationId);
            }
        },
        onSettled: async (_data, _error, changes) => {
            await Promise.all([
                invalidateInboxes(queryClient),
                ...[...new Set(changes.map((change) => change.conversationId))].map((id) =>
                    queryClient.invalidateQueries({ queryKey: chatQueryKeys.conversation(id) }),
                ),
            ]);
        },
    });
}
