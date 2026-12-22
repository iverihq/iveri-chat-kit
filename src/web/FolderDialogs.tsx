import type { UUID } from '@iveri/contracts';
import { CHAT_FOLDER_LIMIT, CHAT_FOLDER_NAME_MAX_LENGTH } from '@iveri/contracts/chat';
import type { ChatConversationSummary } from '@iveri/contracts/chat';
import type { ReactNode } from 'react';
import { useId, useState } from 'react';

import { useChatContext, useChatText } from '../provider/index.js';
import { useConversationFolders, useFoldersEditor, useInbox, type FoldersEditorOptions } from '../query/index.js';
import { canChooseFolders, conversationHeading, describeFolderError } from '../util/index.js';

import { ChatAvatar } from './ChatAvatar.js';
import { ChatDialog } from './ChatDialog.js';
import { ChoiceMark } from './FolderBar.js';
import { ArrowDownIcon, EditIcon, FolderIcon, PlusIcon, SearchIcon, TrashIcon } from './icons.js';
import { cn, DANGER_BUTTON, FOCUS_RING, ICON_BUTTON, PRIMARY_BUTTON, QUIET_BUTTON, TEXT_INPUT } from './style.js';

const CHOICE = cn(
    'flex w-full items-center gap-3 rounded-chat-card px-2.5 py-2 text-start transition-colors duration-fast hover:bg-chat-raised disabled:opacity-50',
    FOCUS_RING,
);

function Problem({ children }: Readonly<{ children: ReactNode }>): React.JSX.Element {
    return (
        <p role="alert" className="text-small text-critical">
            {children}
        </p>
    );
}

export interface ConversationFoldersDialogProps {
    conversation: ChatConversationSummary;
    onClose: () => void;
}

/**
 * Which of my folders a conversation is in, any number of them. Nothing changes until Save, so taking it out of the
 * folder being looked at does not pull the row, and this dialog with it, away half way through.
 */
export function ConversationFoldersDialog({
    conversation,
    onClose,
}: Readonly<ConversationFoldersDialogProps>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const formId = useId();
    const filing = useConversationFolders(conversation);
    const { folders, chosen, newName } = filing;

    const save = async (): Promise<void> => {
        if (!filing.isPending && (await filing.save())) onClose();
    };

    return (
        <ChatDialog
            title={t('chat.folders.file-title', { title: conversationHeading(conversation, translate).title })}
            onClose={onClose}
            footer={
                <>
                    <button type="button" className={QUIET_BUTTON} onClick={onClose}>
                        {t('chat.common.cancel')}
                    </button>
                    <button type="submit" form={formId} className={PRIMARY_BUTTON} disabled={filing.isPending}>
                        {t('chat.common.save')}
                    </button>
                </>
            }
        >
            <form
                id={formId}
                className="flex flex-col gap-3 pt-1"
                onSubmit={(event) => {
                    event.preventDefault();
                    void save();
                }}
            >
                <p className="text-caption text-chat-muted">{t('chat.folders.hint')}</p>
                {filing.isLoading && <p className="py-2 text-small text-chat-muted">{t('chat.common.loading')}</p>}
                {filing.hasFailed && <Problem>{t('chat.folders.failed')}</Problem>}
                {folders.length > 0 && (
                    <ul className="flex flex-col gap-0.5" aria-label={t('chat.folders.title')}>
                        {folders.map((folder) => {
                            const isChosen = chosen.has(folder.id);

                            return (
                                <li key={folder.id}>
                                    <button
                                        type="button"
                                        role="checkbox"
                                        aria-checked={isChosen}
                                        onClick={() => {
                                            filing.toggle(folder.id);
                                        }}
                                        className={cn(CHOICE, isChosen && 'bg-chat-accent-soft')}
                                    >
                                        <FolderIcon className="text-chat-muted" />
                                        <span className="min-w-0 flex-1 text-body font-medium break-words text-chat-ink">
                                            {folder.name}
                                        </span>
                                        <ChoiceMark isChosen={isChosen} />
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                )}
                {newName !== null ? (
                    <input
                        aria-label={t('chat.folders.name-label')}
                        placeholder={t('chat.folders.name-label')}
                        value={newName}
                        maxLength={CHAT_FOLDER_NAME_MAX_LENGTH}
                        autoFocus
                        autoComplete="off"
                        onChange={(event) => {
                            filing.setNewName(event.target.value);
                        }}
                        className={TEXT_INPUT}
                    />
                ) : (
                    filing.isReady &&
                    (folders.length < CHAT_FOLDER_LIMIT ? (
                        <button
                            type="button"
                            className={cn(QUIET_BUTTON, 'self-start')}
                            onClick={() => {
                                filing.setNewName('');
                            }}
                        >
                            <PlusIcon className="h-4 w-4" />
                            {t('chat.folders.new')}
                        </button>
                    ) : (
                        <p className="text-caption text-chat-muted">
                            {t('chat.folders.problem.limit', { max: CHAT_FOLDER_LIMIT })}
                        </p>
                    ))
                )}
                {filing.error !== null && <Problem>{describeFolderError(filing.error, translate)}</Problem>}
            </form>
        </ChatDialog>
    );
}

export type FoldersDialogProps = FoldersEditorOptions;

/**
 * My folders: making, naming, ordering and deleting them, and choosing what is in one. One dialog that changes what it
 * holds rather than one over another, so Escape and Tab always belong to what is on screen.
 */
export function FoldersDialog(props: Readonly<FoldersDialogProps>): React.JSX.Element {
    const { onClose } = props;
    const t = useChatText();
    const { translate } = useChatContext();
    const formId = useId();
    const editor = useFoldersEditor(props);
    const { step, go, back, name, isPending, folders } = editor;
    const problem = editor.error === null ? null : <Problem>{describeFolderError(editor.error, translate)}</Problem>;

    const backButton = (
        <button type="button" className={QUIET_BUTTON} onClick={back}>
            {t('chat.common.cancel')}
        </button>
    );

    if (step.type === 'name') {
        return (
            <ChatDialog
                title={t(step.folder === null ? 'chat.folders.new' : 'chat.folders.rename-title')}
                onClose={onClose}
                footer={
                    <>
                        {backButton}
                        <button
                            type="submit"
                            form={formId}
                            className={PRIMARY_BUTTON}
                            disabled={isPending || name.trim().length === 0}
                        >
                            {t(step.folder === null ? 'chat.folders.make' : 'chat.common.save')}
                        </button>
                    </>
                }
            >
                <form
                    id={formId}
                    className="flex flex-col gap-2 pt-1"
                    onSubmit={(event) => {
                        event.preventDefault();
                        editor.submitName();
                    }}
                >
                    <input
                        aria-label={t('chat.folders.name-label')}
                        aria-describedby={`${formId}-hint`}
                        placeholder={t('chat.folders.name-label')}
                        value={name}
                        maxLength={CHAT_FOLDER_NAME_MAX_LENGTH}
                        autoFocus
                        autoComplete="off"
                        onChange={(event) => {
                            editor.setName(event.target.value);
                        }}
                        className={TEXT_INPUT}
                    />
                    <p id={`${formId}-hint`} className="text-caption text-chat-muted">
                        {t('chat.folders.hint')}
                    </p>
                    {problem}
                </form>
            </ChatDialog>
        );
    }

    if (step.type === 'delete') {
        return (
            <ChatDialog
                title={t('chat.folders.delete-title', { name: step.folder.name })}
                onClose={onClose}
                footer={
                    <>
                        <button type="button" autoFocus className={QUIET_BUTTON} onClick={back}>
                            {t('chat.common.cancel')}
                        </button>
                        <button
                            type="button"
                            className={DANGER_BUTTON}
                            disabled={isPending}
                            onClick={editor.submitDelete}
                        >
                            {t('chat.folders.delete-confirm')}
                        </button>
                    </>
                }
            >
                <p className="text-body text-chat-ink-soft">{t('chat.folders.delete-body')}</p>
                {problem}
            </ChatDialog>
        );
    }

    if (step.type === 'choose') {
        return (
            <ChatDialog
                title={t('chat.folders.choose-title', { name: step.folder.name })}
                onClose={onClose}
                footer={
                    <>
                        {backButton}
                        <button
                            type="button"
                            className={PRIMARY_BUTTON}
                            disabled={isPending}
                            onClick={editor.submitChoice}
                        >
                            {t('chat.common.save')}
                        </button>
                    </>
                }
            >
                <ConversationChoice folderId={step.folder.id} choice={editor.choice} onChoose={editor.choose} />
                {problem}
            </ChatDialog>
        );
    }

    return (
        <ChatDialog
            title={t('chat.folders.title')}
            onClose={onClose}
            footer={
                <button
                    type="button"
                    autoFocus
                    className={PRIMARY_BUTTON}
                    disabled={!editor.isReady || folders.length >= CHAT_FOLDER_LIMIT}
                    onClick={() => {
                        go({ type: 'name', folder: null });
                    }}
                >
                    <PlusIcon className="h-4 w-4" />
                    {t('chat.folders.new')}
                </button>
            }
        >
            <div className="flex flex-col gap-3">
                <p className="text-caption text-chat-muted">{t('chat.folders.hint')}</p>
                {editor.isLoading && <p className="py-2 text-small text-chat-muted">{t('chat.common.loading')}</p>}
                {editor.hasFailed && <Problem>{t('chat.folders.failed')}</Problem>}
                {editor.isReady && folders.length === 0 && (
                    <div className="py-4 text-center">
                        <p className="text-body font-semibold text-chat-ink">{t('chat.folders.empty')}</p>
                        <p className="mt-1 text-small text-chat-muted">{t('chat.folders.empty-hint')}</p>
                    </div>
                )}
                {folders.length > 0 && (
                    <ul className="flex flex-col divide-y divide-chat-line" aria-label={t('chat.folders.title')}>
                        {folders.map((folder, index) => (
                            <li key={folder.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2">
                                <button
                                    type="button"
                                    aria-label={t('chat.folders.choose-of', { name: folder.name })}
                                    onClick={() => {
                                        go({ type: 'choose', folder });
                                    }}
                                    className={cn(CHOICE, 'min-w-32 flex-1 py-1')}
                                >
                                    <span className="flex min-w-0 flex-col">
                                        <span className="text-body font-medium break-words text-chat-ink">
                                            {folder.name}
                                        </span>
                                        <span className="text-caption text-chat-muted">
                                            {t('chat.folders.count', { count: folder.conversationCount })}
                                        </span>
                                    </span>
                                </button>
                                <span className="ms-auto flex shrink-0">
                                    {([-1, 1] as const).map((move) => {
                                        // Kept focusable at the end of the list: a button that goes away under the
                                        // keyboard drops its place, and pressing on would be lost.
                                        const isAtEnd = move === -1 ? index === 0 : index === folders.length - 1;

                                        return (
                                            <button
                                                key={move}
                                                type="button"
                                                aria-disabled={isAtEnd}
                                                aria-label={t(
                                                    move === -1 ? 'chat.folders.move-up' : 'chat.folders.move-down',
                                                    { name: folder.name },
                                                )}
                                                onClick={() => {
                                                    if (!isAtEnd) editor.move(folder.id, move);
                                                }}
                                                className={cn(ICON_BUTTON, 'aria-disabled:opacity-40')}
                                            >
                                                <ArrowDownIcon className={cn(move === -1 && 'rotate-180')} />
                                            </button>
                                        );
                                    })}
                                    <button
                                        type="button"
                                        aria-label={t('chat.folders.rename', { name: folder.name })}
                                        onClick={() => {
                                            go({ type: 'name', folder });
                                        }}
                                        className={ICON_BUTTON}
                                    >
                                        <EditIcon />
                                    </button>
                                    <button
                                        type="button"
                                        aria-label={t('chat.folders.delete', { name: folder.name })}
                                        onClick={() => {
                                            go({ type: 'delete', folder });
                                        }}
                                        className={cn(ICON_BUTTON, 'hover:text-critical')}
                                    >
                                        <TrashIcon />
                                    </button>
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
                {folders.length >= CHAT_FOLDER_LIMIT && (
                    <p className="text-caption text-chat-muted">
                        {t('chat.folders.problem.limit', { max: CHAT_FOLDER_LIMIT })}
                    </p>
                )}
                {problem}
            </div>
        </ChatDialog>
    );
}

interface ConversationChoiceProps {
    folderId: UUID;
    /** Only what differs from what the folder holds. */
    choice: ReadonlyMap<UUID, boolean>;
    onChoose: (conversationId: UUID, isIn: boolean, wasIn: boolean) => void;
}

/** My inbox as a list to tick: what is in the folder is ticked already. */
function ConversationChoice({ folderId, choice, onChoose }: Readonly<ConversationChoiceProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale } = useChatContext();
    const inbox = useInbox('inbox');
    const [query, setQuery] = useState('');
    const wanted = query.trim().toLocaleLowerCase(locale);
    const rows = inbox.conversations
        .filter(canChooseFolders)
        .map((conversation) => ({ conversation, heading: conversationHeading(conversation, translate) }))
        .filter(({ heading }) => wanted.length === 0 || heading.title.toLocaleLowerCase(locale).includes(wanted));

    return (
        <div className="flex flex-col gap-3">
            <div className="relative pt-1">
                <SearchIcon className="pointer-events-none absolute start-3 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-chat-faint" />
                <input
                    type="search"
                    value={query}
                    autoFocus
                    onChange={(event) => {
                        setQuery(event.target.value);
                    }}
                    aria-label={t('chat.forward.search')}
                    placeholder={t('chat.forward.search')}
                    className={cn(TEXT_INPUT, 'ps-9')}
                />
            </div>
            {inbox.isLoading && <p className="py-3 text-small text-chat-muted">{t('chat.common.loading')}</p>}
            {inbox.isError && <Problem>{t('chat.inbox.error')}</Problem>}
            {!inbox.isLoading && !inbox.isError && rows.length === 0 && (
                <p className="py-3 text-small text-chat-muted">{t('chat.folders.choose-empty')}</p>
            )}
            <ul className="flex max-h-80 flex-col gap-0.5 overflow-y-auto" aria-label={t('chat.forward.choices')}>
                {rows.map(({ conversation, heading }) => {
                    const wasIn = conversation.folderIds?.includes(folderId) === true;
                    const isChosen = choice.get(conversation.id) ?? wasIn;

                    return (
                        <li key={conversation.id}>
                            <button
                                type="button"
                                role="checkbox"
                                aria-checked={isChosen}
                                aria-label={heading.title}
                                onClick={() => {
                                    onChoose(conversation.id, !isChosen, wasIn);
                                }}
                                className={cn(CHOICE, isChosen && 'bg-chat-accent-soft')}
                            >
                                <ChatAvatar
                                    name={heading.title}
                                    image={heading.avatar}
                                    isSelf={heading.isSelf}
                                    size="sm"
                                    className="h-10 w-10"
                                />
                                <span className="min-w-0 flex-1 truncate text-body font-medium text-chat-ink">
                                    {heading.title}
                                </span>
                                <ChoiceMark isChosen={isChosen} />
                            </button>
                        </li>
                    );
                })}
            </ul>
            {inbox.hasMore && (
                <button
                    type="button"
                    className={cn(QUIET_BUTTON, 'self-center')}
                    disabled={inbox.isLoadingMore}
                    onClick={inbox.loadMore}
                >
                    {t(inbox.isLoadingMore ? 'chat.common.loading' : 'chat.common.show-more')}
                </button>
            )}
        </div>
    );
}
