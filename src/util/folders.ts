import type { UUID } from '@iveri/contracts';
import {
    CHAT_FOLDER_CONVERSATION_LIMIT,
    CHAT_FOLDER_LIMIT,
    ChatFolderRefusal,
    type ChatConversationSummary,
    type ChatFolder,
    type ChatFolders,
} from '@iveri/contracts/chat';

import { isChatApiError } from '../client/index.js';
import type { ChatTranslate } from '../i18n/index.js';

import { describeError, type ChatMessageText } from './refusal.js';

const FOLDER_REFUSAL_TEXT: Record<ChatFolderRefusal, ChatMessageText> = {
    [ChatFolderRefusal.LIMIT]: { key: 'chat.folders.problem.limit', values: { max: CHAT_FOLDER_LIMIT } },
    [ChatFolderRefusal.FULL]: { key: 'chat.folders.problem.full', values: { max: CHAT_FOLDER_CONVERSATION_LIMIT } },
    [ChatFolderRefusal.NAME_TAKEN]: { key: 'chat.folders.problem.name-taken' },
};

/** What to say when something about my folders was refused: their own refusals, or anything else that went wrong. */
export function describeFolderError(error: unknown, t: ChatTranslate): string {
    const reason = isChatApiError(error) ? error.details?.reason : undefined;
    const text = Object.entries(FOLDER_REFUSAL_TEXT).find(([refusal]) => refusal === reason)?.[1];

    return text === undefined ? describeError(error, t) : t(text.key, text.values);
}

/** Whether I can file it: an accepted conversation, from a server that has folders. */
export function canChooseFolders(conversation: Pick<ChatConversationSummary, 'isRequest' | 'folderIds'>): boolean {
    return !conversation.isRequest && conversation.folderIds !== undefined;
}

/** What was added to a choice and what was taken out of it, since it was opened. */
export function choiceChanges(before: ReadonlySet<UUID>, after: ReadonlySet<UUID>): { added: UUID[]; removed: UUID[] } {
    return {
        added: [...after].filter((id) => !before.has(id)),
        removed: [...before].filter((id) => !after.has(id)),
    };
}

/** The ids with one moved a place earlier (`-1`) or later (`1`); the same ids when it is already at that end. */
export function movedBy(ids: readonly UUID[], id: UUID, step: -1 | 1): UUID[] {
    const from = ids.indexOf(id);
    const to = from + step;
    if (from === -1 || to < 0 || to >= ids.length) return [...ids];
    const next = [...ids];
    next.splice(from, 1);
    next.splice(to, 0, id);

    return next;
}

export interface FolderFit {
    /** The width of each entry as it would be drawn whole, "All" first. */
    widths: readonly number[];
    available: number;
    /** What the button for the rest takes. */
    moreWidth: number;
    gap: number;
    selectedIndex: number;
}

/**
 * Which entries of the folder row are drawn: as many as fit on one line, in order, with the rest behind "More", so the
 * row never scrolls sideways. "All" and the chosen folder are always among them, whatever they take.
 */
export function fitFolders({ widths, available, moreWidth, gap, selectedIndex }: FolderFit): number[] {
    const everything = widths.map((_width, index) => index);
    const lengthOf = (indexes: readonly number[]): number =>
        indexes.reduce((total, index) => total + widths[index], 0) + Math.max(0, indexes.length - 1) * gap;
    if (lengthOf(everything) <= available) return everything;

    const kept = new Set([0, selectedIndex]);
    const budget = available - moreWidth - gap;
    for (const index of everything) {
        if (kept.has(index)) continue;
        // In order, and stopping at the first that does not fit: a later, shorter one would jump its place.
        if (lengthOf([...kept, index]) > budget) break;
        kept.add(index);
    }

    return everything.filter((index) => kept.has(index));
}

/** One entry of the folder row: a folder of mine, or the whole inbox. */
export interface FolderEntry extends Pick<ChatFolder, 'name' | 'unreadCount' | 'hasMarkedUnread'> {
    /** Null for the whole inbox. */
    id: UUID | null;
}

/** "All" with what is unread in the whole inbox, then my folders in my order. */
export function folderEntries(folders: ChatFolders, allLabel: string): FolderEntry[] {
    return [
        { id: null, name: allLabel, unreadCount: folders.unreadCount, hasMarkedUnread: folders.hasMarkedUnread },
        ...folders.folders,
    ];
}

export function isEntryUnread(entry: FolderEntry): boolean {
    return entry.unreadCount > 0 || entry.hasMarkedUnread;
}
