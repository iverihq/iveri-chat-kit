import type { Maybe, UUID } from '@iveri/contracts';
import type { ChatInboxFolder } from '@iveri/contracts/chat';
import type { KeyboardEvent, ReactNode } from 'react';
import { useEffect, useId, useRef, useState } from 'react';

import { useChatContext, useChatRealtime, useChatText, useNow } from '../provider/index.js';
import { useFolders, useInbox, useInboxSearch } from '../query/index.js';
import { formatInboxTime, productText } from '../util/index.js';

import { ChatThemeScope } from './ChatThemeScope.js';
import { ConnectionBar } from './ConnectionBar.js';
import { EventList } from './EventList.js';
import { FolderBar } from './FolderBar.js';
import { FoldersDialog } from './FolderDialogs.js';
import {
    ArchiveIcon,
    AtIcon,
    BackIcon,
    BellIcon,
    ChatBubblesIcon,
    CloseIcon,
    EventIcon,
    FolderIcon,
    PlusIcon,
    SearchIcon,
    StarIcon,
} from './icons.js';
import { InboxRow } from './InboxRow.js';
import { MentionedList } from './MentionedList.js';
import { DueRemindersBar, ReminderList } from './ReminderList.js';
import { StarredList } from './StarredList.js';
import { cn, FOCUS_RING, ICON_BUTTON, PRIMARY_BUTTON, QUIET_BUTTON } from './style.js';
import { useKeptFocus } from './use-kept-focus.js';

const FOLDERS: readonly ChatInboxFolder[] = ['inbox', 'requests', 'archived'];

const FOLDER_LABEL = {
    inbox: 'chat.inbox.tab.inbox',
    requests: 'chat.inbox.tab.requests',
    archived: 'chat.inbox.tab.archived',
} as const;

const EMPTY_TITLE = {
    inbox: 'chat.inbox.empty.inbox',
    requests: 'chat.inbox.empty.requests',
    archived: 'chat.inbox.empty.archived',
} as const;

const EMPTY_HINT = {
    inbox: 'chat.inbox.empty.inbox-hint',
    requests: 'chat.inbox.empty.requests-hint',
    archived: 'chat.inbox.empty.archived-hint',
} as const;

export interface ChatSelectOptions {
    /** A message to open the conversation at: a search hit. */
    seq?: number;
}

export interface ChatInboxProps {
    onSelectConversation: (conversationId: UUID, options?: ChatSelectOptions) => void;
    selectedConversationId?: Maybe<UUID>;
    /** Narrows to one product's conversations: Ezo's Messages page passes `'social'`. */
    product?: Maybe<string>;
    /** Controlled folder; uncontrolled (starting at the inbox) when absent. */
    folder?: ChatInboxFolder;
    onFolderChange?: (folder: ChatInboxFolder) => void;
    /**
     * Which of my own folders is open, with `allowFolders`: null for the whole inbox, uncontrolled when absent. One that
     * is gone, deleted here or on another device, shows the whole inbox.
     */
    customFolderId?: Maybe<UUID>;
    onCustomFolderChange?: (folderId: UUID | null) => void;
    /** Shows a "New conversation" button. Only in the Baasi network, where a person can start one. */
    onNewConversation?: () => void;
    /**
     * Drawn in place of "No conversations yet", in the inbox itself with nothing in it: the app's own first steps, since
     * only the app knows where people are found and invited.
     */
    emptyInbox?: ReactNode;
    /** Off for a product page that only ever has one kind of conversation. */
    showFolders?: boolean;
    showSearch?: boolean;
    /** Drawn above the search: the page's own title, in the app's own words. */
    heading?: ReactNode;
    className?: string;
}

function SkeletonRows(): React.JSX.Element {
    return (
        <ul aria-hidden="true" className="flex flex-col gap-1 px-2 py-2">
            {[0, 1, 2, 3, 4].map((row) => (
                <li key={row} className="flex items-center gap-3 px-3 py-2.5">
                    <span className="h-11 w-11 shrink-0 animate-shimmer rounded-full bg-linear-to-r from-chat-sunken via-chat-raised to-chat-sunken bg-[length:200%_100%]" />
                    <span className="flex flex-1 flex-col gap-2">
                        <span className="h-3.5 w-2/5 animate-shimmer rounded-full bg-linear-to-r from-chat-sunken via-chat-raised to-chat-sunken bg-[length:200%_100%]" />
                        <span className="h-3 w-4/5 animate-shimmer rounded-full bg-linear-to-r from-chat-sunken via-chat-raised to-chat-sunken bg-[length:200%_100%]" />
                    </span>
                </li>
            ))}
        </ul>
    );
}

function EmptyState({
    title,
    hint,
    icon,
    children,
}: Readonly<{ title: string; hint: string; icon: ReactNode; children?: ReactNode }>): React.JSX.Element {
    return (
        <div className="flex flex-col items-center px-8 py-14 text-center">
            <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-chat-accent-soft text-chat-accent">
                {icon}
            </span>
            <p className="font-chat-display text-h3 font-semibold text-chat-ink">{title}</p>
            <p className="mt-1 max-w-xs text-small text-chat-muted">{hint}</p>
            {children}
        </div>
    );
}

/** The component itself, inside the theme scope the exported one adds. */
function ChatInboxView({
    onSelectConversation,
    selectedConversationId,
    product,
    folder: controlledFolder,
    onFolderChange,
    customFolderId,
    onCustomFolderChange,
    onNewConversation,
    emptyInbox,
    showFolders = true,
    showSearch = true,
    heading,
    className,
}: Readonly<ChatInboxProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone, allowStars, allowMentions, allowFolders, allowEvents, allowReminders } =
        useChatContext();
    const now = useNow();
    useChatRealtime();
    // Lists of my own that stand in place of the inbox, each behind a button beside the search.
    const [wantedList, setWantedList] = useState<'starred' | 'mentions' | 'events' | 'reminders' | null>(null);
    const showsStarred = allowStars && wantedList === 'starred';
    const showsMentions = allowMentions && wantedList === 'mentions';
    // Events are only in Baasi's own groups, so a page narrowed to one product has none.
    const hasEvents = allowEvents && (product === null || product === undefined);
    const showsEvents = hasEvents && wantedList === 'events';
    // As with events: what I am reminded about is in conversations people made, never in a product's.
    const hasReminders = allowReminders && (product === null || product === undefined);
    const showsReminders = hasReminders && wantedList === 'reminders';
    const showsOwnList = showsStarred || showsMentions || showsEvents || showsReminders;

    const [ownFolder, setOwnFolder] = useState<ChatInboxFolder>('inbox');
    const folder = controlledFolder ?? ownFolder;
    const [search, setSearch] = useState('');
    // Folders are kept over the whole of my inbox, so a page narrowed to one product has none.
    const hasFolders = allowFolders && showFolders && (product === null || product === undefined);
    const folders = useFolders({ enabled: hasFolders });
    const [ownFolderId, setOwnFolderId] = useState<UUID | null>(null);
    const [arranging, setArranging] = useState<'all' | 'choose' | null>(null);
    const wantedFolderId = customFolderId === undefined ? ownFolderId : customFolderId;
    const openFolder = folders.data?.folders.find((entry) => entry.id === wantedFolderId);
    // Until the list is here the wanted one is taken on trust, so an address naming a folder opens on it at once.
    const openFolderId =
        hasFolders && folder === 'inbox' ? (folders.data === undefined ? wantedFolderId : openFolder?.id) : undefined;
    const inbox = useInbox(folder, { product, folderId: openFolderId });
    const found = useInboxSearch(showSearch ? search : '', {
        folder,
        loaded: inbox.conversations,
        isComplete: !inbox.hasMore,
        product,
        folderId: openFolderId,
    });
    const { isSearching, conversations: matches } = found;
    const tabsId = useId();
    const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
    const header = useRef<HTMLElement>(null);
    const searchField = useRef<HTMLInputElement>(null);
    const backButton = useRef<HTMLButtonElement>(null);
    const rows = useRef<HTMLUListElement>(null);
    const keptFocus = useKeptFocus(rows);
    const shownList = showsOwnList ? wantedList : null;
    const lastList = useRef(shownList);

    // The button that opens one of my lists goes when it opens, and the one that closes it when it closes.
    useEffect(() => {
        const before = lastList.current;
        lastList.current = shownList;
        if (before === shownList || (document.activeElement !== null && document.activeElement !== document.body))
            return;
        if (shownList !== null) backButton.current?.focus();
        else header.current?.querySelector<HTMLElement>(`[data-opens-list="${before ?? ''}"]`)?.focus();
    }, [shownList]);

    const chooseFolder = (next: ChatInboxFolder): void => {
        setOwnFolder(next);
        onFolderChange?.(next);
    };

    const chooseCustomFolder = (next: UUID | null): void => {
        setOwnFolderId(next);
        onCustomFolderChange?.(next);
    };

    const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number): void => {
        const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
        if (step === 0) return;
        event.preventDefault();
        const next = (index + step + FOLDERS.length) % FOLDERS.length;
        chooseFolder(FOLDERS[next]);
        tabRefs.current[next]?.focus();
    };

    const renderRows = (): React.JSX.Element => (
        <ul ref={rows} className="flex flex-col gap-0.5" {...keptFocus}>
            {matches.map((conversation) => (
                <InboxRow
                    key={conversation.id}
                    conversation={conversation}
                    isSelected={conversation.id === selectedConversationId}
                    now={now}
                    onSelect={() => {
                        onSelectConversation(conversation.id);
                    }}
                />
            ))}
        </ul>
    );

    const renderBody = (): ReactNode => {
        if (inbox.isLoading) return <SkeletonRows />;

        // What is already on screen stays there when a refresh cannot get through.
        if (inbox.isError && inbox.conversations.length === 0) {
            return (
                <div role="alert" className="flex flex-col items-center gap-3 px-6 py-12 text-center">
                    <p className="text-body text-chat-ink-soft">{t('chat.inbox.error')}</p>
                    <button type="button" className={QUIET_BUTTON} onClick={inbox.refetch}>
                        {t('chat.common.retry')}
                    </button>
                </div>
            );
        }

        if (isSearching) {
            return (
                <div className="flex flex-col gap-4 px-2 py-2">
                    {matches.length > 0 && (
                        <section aria-label={t('chat.inbox.search.conversations')}>
                            <h3 className="px-3 pb-1 text-caption font-semibold text-chat-faint">
                                {t('chat.inbox.search.conversations')}
                            </h3>
                            {renderRows()}
                        </section>
                    )}
                    {found.messages.length > 0 && (
                        <section aria-label={t('chat.inbox.search.messages')}>
                            <h3 className="px-3 pb-1 text-caption font-semibold text-chat-faint">
                                {t('chat.inbox.search.messages')}
                            </h3>
                            <ul className="flex flex-col gap-0.5">
                                {found.messages.map((hit) => (
                                    <li key={hit.messageId}>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                onSelectConversation(hit.conversationId, { seq: hit.seq });
                                            }}
                                            className={cn(
                                                'flex w-full flex-col gap-0.5 rounded-chat-card px-3 py-2 text-start hover:bg-chat-raised',
                                                FOCUS_RING,
                                            )}
                                        >
                                            <span className="flex items-baseline gap-2">
                                                <span className="truncate text-label font-semibold text-chat-ink">
                                                    {hit.isSelf === true
                                                        ? t('chat.self.title')
                                                        : productText(hit.conversationTitle, translate)}
                                                </span>
                                                <span className="ms-auto shrink-0 text-caption text-chat-faint tabular-nums">
                                                    {formatInboxTime(hit.sentAt, translate, { locale, timeZone, now })}
                                                </span>
                                            </span>
                                            <span className="line-clamp-2 text-small text-chat-muted">
                                                {hit.senderName === null
                                                    ? hit.excerpt
                                                    : t('chat.preview.sender', {
                                                          name: hit.senderName,
                                                          text: hit.excerpt,
                                                      })}
                                            </span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}
                    {found.isError && (
                        <p role="alert" className="px-6 text-center text-small text-chat-muted">
                            {t('chat.thread.search.error')}
                        </p>
                    )}
                    {found.hasNothing && (
                        <p className="px-6 pt-10 pb-2 text-center text-small text-chat-muted">
                            {openFolder === undefined
                                ? t('chat.inbox.search.empty', { query: found.query })
                                : t('chat.folders.search-empty', { query: found.query, folder: openFolder.name })}
                        </p>
                    )}
                    {openFolder !== undefined && (
                        <button
                            type="button"
                            className={cn(QUIET_BUTTON, 'self-center')}
                            onClick={() => {
                                chooseCustomFolder(null);
                            }}
                        >
                            {t('chat.folders.search-all')}
                        </button>
                    )}
                </div>
            );
        }

        if (matches.length === 0 && openFolder !== undefined) {
            return (
                <EmptyState
                    title={t('chat.folders.nothing-in')}
                    hint={t('chat.folders.nothing-in-hint')}
                    icon={<FolderIcon />}
                >
                    <button
                        type="button"
                        className={cn(QUIET_BUTTON, 'mt-4')}
                        onClick={() => {
                            setArranging('choose');
                        }}
                    >
                        {t('chat.folders.choose')}
                    </button>
                </EmptyState>
            );
        }

        if (matches.length === 0 && folder === 'inbox' && emptyInbox !== undefined) return emptyInbox;

        if (matches.length === 0) {
            return (
                <EmptyState
                    title={t(EMPTY_TITLE[folder])}
                    hint={t(EMPTY_HINT[folder])}
                    icon={folder === 'archived' ? <ArchiveIcon /> : <ChatBubblesIcon />}
                />
            );
        }

        return (
            <div className="px-2 py-2">
                {renderRows()}
                {inbox.hasMore && (
                    <div className="flex justify-center py-3">
                        <button
                            type="button"
                            className={QUIET_BUTTON}
                            disabled={inbox.isLoadingMore}
                            onClick={inbox.loadMore}
                        >
                            {inbox.isLoadingMore ? t('chat.common.loading') : t('chat.common.show-more')}
                        </button>
                    </div>
                )}
            </div>
        );
    };

    const body = renderBody();
    // The app's first steps hold their own way to begin, and two such buttons on one empty screen are one too many.
    const showsFirstSteps = !showsOwnList && emptyInbox !== undefined && body === emptyInbox;

    return (
        <section className={cn('flex h-full min-h-0 flex-col bg-chat-surface', className)}>
            <header ref={header} className="flex flex-col gap-3 border-b border-chat-line px-4 pt-4 pb-3">
                {(heading !== undefined || onNewConversation !== undefined) && (
                    <div className="flex min-h-10 items-center gap-3">
                        <div className="min-w-0 flex-1">{heading}</div>
                        {onNewConversation !== undefined && !showsFirstSteps && (
                            <button
                                type="button"
                                className={cn(PRIMARY_BUTTON, 'min-h-9 px-3')}
                                onClick={onNewConversation}
                            >
                                <PlusIcon className="h-4 w-4" />
                                <span>{t('chat.inbox.new')}</span>
                            </button>
                        )}
                    </div>
                )}
                {showsOwnList && (
                    <div className="flex min-h-10 items-center gap-2">
                        <button
                            ref={backButton}
                            type="button"
                            aria-label={t('chat.starred.back')}
                            onClick={() => {
                                setWantedList(null);
                            }}
                            className={cn(ICON_BUTTON, 'h-9 w-9')}
                        >
                            <BackIcon className="h-5 w-5" />
                        </button>
                        <h2 className="min-w-0 font-chat-display text-h3 font-semibold break-words text-chat-ink">
                            {t(
                                showsStarred
                                    ? 'chat.starred.title'
                                    : showsMentions
                                      ? 'chat.mentions.title'
                                      : showsReminders
                                        ? 'chat.reminder.mine-title'
                                        : 'chat.event.mine-title',
                            )}
                        </h2>
                    </div>
                )}
                {showSearch && !showsOwnList && (
                    <div className="flex items-center gap-1.5">
                        <div className="relative min-w-0 flex-1">
                            <SearchIcon className="pointer-events-none absolute start-3 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-chat-faint" />
                            <input
                                ref={searchField}
                                type="search"
                                value={search}
                                onChange={(event) => {
                                    setSearch(event.target.value);
                                }}
                                aria-label={t('chat.inbox.search.label')}
                                placeholder={
                                    openFolder === undefined
                                        ? t('chat.inbox.search.placeholder')
                                        : t('chat.folders.search-in', { folder: openFolder.name })
                                }
                                className={cn(
                                    'block w-full rounded-chat-control border border-transparent bg-chat-sunken py-2 ps-9 pe-9 text-body text-ellipsis text-chat-ink placeholder:text-chat-faint',
                                    'transition-colors duration-fast hover:border-chat-line focus:border-chat-accent focus:bg-chat-surface',
                                    '[&::-webkit-search-cancel-button]:hidden',
                                    FOCUS_RING,
                                )}
                            />
                            {search.length > 0 && (
                                <button
                                    type="button"
                                    aria-label={t('chat.inbox.search.clear')}
                                    onClick={() => {
                                        setSearch('');
                                        searchField.current?.focus();
                                    }}
                                    className={cn(ICON_BUTTON, 'absolute end-0.5 top-1/2 h-8 w-8 -translate-y-1/2')}
                                >
                                    <CloseIcon className="h-4 w-4" />
                                </button>
                            )}
                        </div>
                        {hasFolders && (
                            <button
                                type="button"
                                aria-label={t('chat.folders.title')}
                                title={t('chat.folders.title')}
                                onClick={() => {
                                    setArranging('all');
                                }}
                                className={cn(ICON_BUTTON, 'h-9 w-9 shrink-0')}
                            >
                                <FolderIcon className="h-5 w-5" />
                            </button>
                        )}
                        {hasReminders && (
                            <button
                                type="button"
                                aria-label={t('chat.reminder.mine-title')}
                                title={t('chat.reminder.mine-title')}
                                data-opens-list="reminders"
                                onClick={() => {
                                    setSearch('');
                                    setWantedList('reminders');
                                }}
                                className={cn(ICON_BUTTON, 'h-9 w-9 shrink-0')}
                            >
                                <BellIcon className="h-5 w-5" />
                            </button>
                        )}
                        {hasEvents && (
                            <button
                                type="button"
                                aria-label={t('chat.event.mine-title')}
                                title={t('chat.event.mine-title')}
                                data-opens-list="events"
                                onClick={() => {
                                    setSearch('');
                                    setWantedList('events');
                                }}
                                className={cn(ICON_BUTTON, 'h-9 w-9 shrink-0')}
                            >
                                <EventIcon className="h-5 w-5" />
                            </button>
                        )}
                        {allowMentions && (
                            <button
                                type="button"
                                aria-label={t('chat.mentions.title')}
                                title={t('chat.mentions.title')}
                                data-opens-list="mentions"
                                onClick={() => {
                                    setSearch('');
                                    setWantedList('mentions');
                                }}
                                className={cn(ICON_BUTTON, 'h-9 w-9 shrink-0')}
                            >
                                <AtIcon className="h-5 w-5" />
                            </button>
                        )}
                        {allowStars && (
                            <button
                                type="button"
                                aria-label={t('chat.starred.title')}
                                title={t('chat.starred.title')}
                                data-opens-list="starred"
                                onClick={() => {
                                    setSearch('');
                                    setWantedList('starred');
                                }}
                                className={cn(ICON_BUTTON, 'h-9 w-9 shrink-0')}
                            >
                                <StarIcon className="h-5 w-5" />
                            </button>
                        )}
                    </div>
                )}
                {hasReminders && !isSearching && !showsOwnList && (
                    <DueRemindersBar
                        onOpen={() => {
                            setWantedList('reminders');
                        }}
                    />
                )}
                {showFolders && !isSearching && !showsOwnList && (
                    <div
                        role="tablist"
                        aria-label={t('chat.inbox.tabs')}
                        className="flex gap-0.5 rounded-chat-control bg-chat-sunken p-0.5"
                    >
                        {FOLDERS.map((entry, index) => {
                            const isSelected = entry === folder;

                            return (
                                <button
                                    key={entry}
                                    ref={(node) => {
                                        tabRefs.current[index] = node;
                                    }}
                                    type="button"
                                    role="tab"
                                    id={`${tabsId}-${entry}`}
                                    aria-selected={isSelected}
                                    aria-controls={`${tabsId}-panel`}
                                    tabIndex={isSelected ? 0 : -1}
                                    onClick={() => {
                                        chooseFolder(entry);
                                    }}
                                    onKeyDown={(event) => {
                                        onTabKeyDown(event, index);
                                    }}
                                    className={cn(
                                        'min-h-8 flex-auto rounded-[calc(var(--radius-control)-2px)] px-2.5 text-label whitespace-nowrap transition-colors duration-fast',
                                        isSelected
                                            ? 'bg-chat-surface font-semibold text-chat-ink shadow-sm'
                                            : 'font-medium text-chat-muted hover:text-chat-ink',
                                        FOCUS_RING,
                                    )}
                                >
                                    {t(FOLDER_LABEL[entry])}
                                </button>
                            );
                        })}
                    </div>
                )}
                {hasFolders &&
                    folder === 'inbox' &&
                    !isSearching &&
                    !showsOwnList &&
                    folders.data !== undefined &&
                    folders.data.folders.length > 0 && (
                        <FolderBar folders={folders.data} selectedId={openFolder?.id} onSelect={chooseCustomFolder} />
                    )}
            </header>
            <ConnectionBar />
            <div
                id={`${tabsId}-panel`}
                role={showFolders && !isSearching && !showsOwnList ? 'tabpanel' : undefined}
                aria-labelledby={showFolders && !isSearching && !showsOwnList ? `${tabsId}-${folder}` : undefined}
                className="min-h-0 flex-1 overflow-y-auto"
            >
                {showsStarred ? (
                    <StarredList
                        product={product}
                        onOpen={(entry) => {
                            onSelectConversation(entry.conversationId, { seq: entry.seq });
                        }}
                    />
                ) : showsMentions ? (
                    <MentionedList
                        product={product}
                        onOpen={(entry) => {
                            onSelectConversation(entry.conversationId, { seq: entry.seq });
                        }}
                    />
                ) : showsReminders ? (
                    <ReminderList
                        onOpen={(entry) => {
                            onSelectConversation(entry.conversationId, { seq: entry.seq });
                        }}
                    />
                ) : showsEvents ? (
                    <div className="px-2 py-2">
                        <EventList
                            onOpen={(entry) => {
                                onSelectConversation(entry.conversationId, { seq: entry.seq });
                            }}
                        />
                    </div>
                ) : (
                    body
                )}
            </div>
            {arranging !== null && (
                <FoldersDialog
                    chooseFor={arranging === 'choose' ? openFolder : undefined}
                    onMade={(made) => {
                        // Shown once it is made, so what is chosen for it is seen arriving.
                        if (folder !== 'inbox') chooseFolder('inbox');
                        chooseCustomFolder(made.id);
                    }}
                    onClose={() => {
                        setArranging(null);
                    }}
                />
            )}
        </section>
    );
}

/**
 * The list of conversations: three folders and, with `allowFolders`, my own over the first, a search over them and over my own messages, and a row per
 * conversation with what is unread. A component on its own, so a desktop page can show it beside
 * `ChatThread` and a phone can show one at a time.
 *
 * Drawn in the `ChatProvider` theme, when there is one.
 */
export function ChatInbox(props: Readonly<ChatInboxProps>): React.JSX.Element {
    return (
        <ChatThemeScope>
            <ChatInboxView {...props} />
        </ChatThemeScope>
    );
}
