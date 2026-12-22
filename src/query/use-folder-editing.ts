import type { UUID } from '@iveri/contracts';
import type { ChatConversationSummary, ChatFolder } from '@iveri/contracts/chat';
import { useState } from 'react';

import type { ChatApiError } from '../client/index.js';
import { choiceChanges, movedBy } from '../util/index.js';

import {
    useChangeFolders,
    useCreateFolder,
    useDeleteFolder,
    useFolders,
    useOrderFolders,
    useRenameFolder,
} from './use-folders.js';

export interface ConversationFoldersState {
    folders: ChatFolder[];
    isLoading: boolean;
    /** My folders are here, so whether there are none is known. */
    isReady: boolean;
    chosen: ReadonlySet<UUID>;
    toggle: (folderId: UUID) => void;
    /** What is written for a new folder; null while its field is not open. */
    newName: string | null;
    setNewName: (name: string) => void;
    isPending: boolean;
    /** What a save was refused with. */
    error: ChatApiError | null;
    /** The folders themselves could not be read. */
    hasFailed: boolean;
    /** True once everything chosen holds. A refusal is in `error`, and the choice stays for another try. */
    save: () => Promise<boolean>;
}

/**
 * Choosing which of my folders a conversation is in, the same on a phone and on the web. Nothing changes until `save`, so
 * taking it out of the folder being looked at does not pull the row, and what is open over it, away half way through.
 */
export function useConversationFolders(
    conversation: Pick<ChatConversationSummary, 'id' | 'folderIds'>,
): ConversationFoldersState {
    const folders = useFolders();
    const change = useChangeFolders();
    const create = useCreateFolder();
    const [before, setBefore] = useState<ReadonlySet<UUID>>(() => new Set(conversation.folderIds ?? []));
    const [chosen, setChosen] = useState<ReadonlySet<UUID>>(before);
    const [name, setName] = useState<string | null>(null);
    const list = folders.data?.folders ?? [];
    const isReady = folders.data !== undefined;

    return {
        folders: list,
        isLoading: folders.isLoading,
        isReady,
        chosen,
        toggle: (folderId): void => {
            setChosen((current) => {
                const next = new Set(current);
                if (!next.delete(folderId)) next.add(folderId);

                return next;
            });
        },
        newName: name ?? (isReady && list.length === 0 ? '' : null),
        setNewName: setName,
        isPending: change.isPending || create.isPending,
        error: create.error ?? change.error,
        hasFailed: folders.isError && !isReady,
        save: async (): Promise<boolean> => {
            const conversationId = conversation.id;
            const wanted = (name ?? '').trim();
            try {
                // A name still in the field is meant: saving makes that folder too.
                if (wanted.length > 0) {
                    const made = await create.mutateAsync({ name: wanted, conversationId });
                    setBefore((current) => new Set([...current, made.id]));
                    setChosen((current) => new Set([...current, made.id]));
                    setName(null);
                }
                const { added, removed } = choiceChanges(before, chosen);
                if (added.length + removed.length > 0) {
                    await change.mutateAsync([
                        ...added.map((folderId) => ({ folderId, conversationId, isIn: true })),
                        ...removed.map((folderId) => ({ folderId, conversationId, isIn: false })),
                    ]);
                }

                return true;
            } catch {
                return false;
            }
        },
    };
}

/** What arranging my folders is showing. */
export type FoldersStep =
    | { type: 'list' }
    | { type: 'name'; folder: ChatFolder | null }
    | { type: 'choose'; folder: Pick<ChatFolder, 'id' | 'name'> }
    | { type: 'delete'; folder: ChatFolder };

export interface FoldersEditorOptions {
    /** Opens at choosing what is in this folder, and closes from there. */
    chooseFor?: Pick<ChatFolder, 'id' | 'name'>;
    /** A folder just made, so the inbox can show it. */
    onMade?: (folder: ChatFolder) => void;
    onClose: () => void;
}

export interface FoldersEditor {
    folders: ChatFolder[];
    isLoading: boolean;
    isReady: boolean;
    hasFailed: boolean;
    step: FoldersStep;
    go: (step: FoldersStep) => void;
    /** To the list, or out when it was opened for one folder. */
    back: () => void;
    name: string;
    setName: (name: string) => void;
    submitName: () => void;
    /** Conversations whose place differs from what the folder holds. */
    choice: ReadonlyMap<UUID, boolean>;
    choose: (conversationId: UUID, isIn: boolean, wasIn: boolean) => void;
    submitChoice: () => void;
    submitDelete: () => void;
    move: (folderId: UUID, step: -1 | 1) => void;
    isPending: boolean;
    error: ChatApiError | null;
}

/** Making, naming, ordering and deleting my folders and choosing what is in one, as steps of one dialog or sheet. */
export function useFoldersEditor({ chooseFor, onMade, onClose }: FoldersEditorOptions): FoldersEditor {
    const folders = useFolders();
    const create = useCreateFolder();
    const rename = useRenameFolder();
    const remove = useDeleteFolder();
    const order = useOrderFolders();
    const change = useChangeFolders();
    const [step, setStep] = useState<FoldersStep>(
        chooseFor === undefined ? { type: 'list' } : { type: 'choose', folder: chooseFor },
    );
    const [name, setName] = useState('');
    const [choice, setChoice] = useState<ReadonlyMap<UUID, boolean>>(new Map());
    const list = folders.data?.folders ?? [];
    const isPending = create.isPending || rename.isPending || remove.isPending || change.isPending;

    const go = (next: FoldersStep): void => {
        for (const mutation of [create, rename, remove, order, change]) mutation.reset();
        setName(next.type === 'name' ? (next.folder?.name ?? '') : '');
        setChoice(new Map());
        setStep(next);
    };
    const back = (): void => {
        if (chooseFor === undefined) go({ type: 'list' });
        else onClose();
    };

    return {
        folders: list,
        isLoading: folders.isLoading,
        isReady: folders.data !== undefined,
        hasFailed: folders.isError && folders.data === undefined,
        step,
        go,
        back,
        name,
        setName,
        submitName: (): void => {
            const wanted = name.trim();
            if (step.type !== 'name' || wanted.length === 0 || isPending) return;
            if (step.folder !== null) {
                rename.mutate({ folderId: step.folder.id, name: wanted }, { onSuccess: back });

                return;
            }
            create.mutate(
                { name: wanted },
                {
                    onSuccess: (made) => {
                        onMade?.(made);
                        go({ type: 'choose', folder: made });
                    },
                },
            );
        },
        choice,
        choose: (conversationId, isIn, wasIn): void => {
            const next = new Map(choice);
            if (isIn === wasIn) next.delete(conversationId);
            else next.set(conversationId, isIn);
            setChoice(next);
        },
        submitChoice: (): void => {
            if (step.type !== 'choose' || isPending) return;
            const folderId = step.folder.id;
            const changes = [...choice].map(([conversationId, isIn]) => ({ folderId, conversationId, isIn }));
            if (changes.length === 0) back();
            else change.mutate(changes, { onSuccess: back });
        },
        submitDelete: (): void => {
            if (step.type === 'delete' && !isPending) remove.mutate(step.folder.id, { onSuccess: back });
        },
        move: (folderId, by): void => {
            const ids = list.map((folder) => folder.id);
            const next = movedBy(ids, folderId, by);
            if (next.join() !== ids.join()) order.mutate(next);
        },
        isPending,
        error: create.error ?? rename.error ?? remove.error ?? order.error ?? change.error,
    };
}
