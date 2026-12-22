import type { Maybe, UUID } from '@iveri/contracts';
import type { ChatFolders } from '@iveri/contracts/chat';
import type { ReactNode } from 'react';
import { useLayoutEffect, useRef, useState } from 'react';

import { useChatContext, useChatText } from '../provider/index.js';
import { fitFolders, folderEntries, formatUnreadBadge, isEntryUnread, type FolderEntry } from '../util/index.js';

import { ChatMenu } from './ChatMenu.js';
import { CheckIcon, FolderIcon } from './icons.js';
import { cn, FOCUS_RING } from './style.js';

const GAP = 6;

const CHIP =
    'inline-flex h-8 min-w-0 items-center gap-1.5 rounded-full border px-3 text-label whitespace-nowrap transition-colors duration-fast';

/** What is unread in a folder: how many, or a dot when something in it is only marked unread. */
function UnreadMark({
    entry,
    isSelected,
}: Readonly<{ entry: FolderEntry; isSelected: boolean }>): React.JSX.Element | null {
    const { locale } = useChatContext();
    const badge = formatUnreadBadge(entry.unreadCount, locale);
    if (badge.length > 0) {
        return (
            <span
                aria-hidden="true"
                className={cn(
                    'shrink-0 rounded-full px-1.5 text-caption font-semibold tabular-nums',
                    isSelected ? 'bg-chat-accent text-chat-accent-ink' : 'bg-chat-sunken text-chat-ink-soft',
                )}
            >
                {badge}
            </span>
        );
    }

    return entry.hasMarkedUnread ? (
        <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-chat-accent" />
    ) : null;
}

export interface FolderBarProps {
    folders: ChatFolders;
    selectedId: Maybe<UUID>;
    onSelect: (folderId: UUID | null) => void;
}

/**
 * "All" and my folders over the inbox, each with what is unread in it, on one line. What does not fit is behind "More";
 * nothing here scrolls sideways. A copy nobody sees is what is measured, so an entry is known to fit before it shows.
 */
export function FolderBar({ folders, selectedId, onSelect }: Readonly<FolderBarProps>): React.JSX.Element {
    const t = useChatText();
    const row = useRef<HTMLDivElement>(null);
    const ruler = useRef<HTMLDivElement>(null);
    const [shown, setShown] = useState<number[] | null>(null);
    const entries = folderEntries(folders, t('chat.folders.all'));
    const selectedIndex = Math.max(
        0,
        entries.findIndex((entry) => entry.id === (selectedId ?? null)),
    );
    // Two folders that change places, or a count that moves between them, leave the copy as wide as it was, so its size
    // alone does not say that something has to be measured again.
    const faces = entries.map(({ name, unreadCount, hasMarkedUnread }) => [name, unreadCount, hasMarkedUnread]);
    const facesKey = JSON.stringify(faces);

    useLayoutEffect(() => {
        const measure = (): void => {
            // No width at all is a row that is not laid out (a hidden pane), which says nothing about what fits.
            if (row.current === null || ruler.current === null || row.current.clientWidth === 0) return;
            const widths = [...ruler.current.children].map((child) => child.getBoundingClientRect().width);
            const moreWidth = widths.pop() ?? 0;
            const next = fitFolders({
                widths,
                available: row.current.clientWidth,
                moreWidth,
                gap: GAP,
                selectedIndex,
            });
            setShown((current) => (current?.join() === next.join() ? current : next));
        };
        measure();
        if (typeof ResizeObserver === 'undefined') return undefined;
        const observer = new ResizeObserver(measure);
        // The copy as well as the row: its width moves when a count, a name or the web font does.
        for (const node of [row.current, ruler.current]) if (node !== null) observer.observe(node);

        return (): void => {
            observer.disconnect();
        };
    }, [selectedIndex, facesKey]);

    const face = (entry: FolderEntry, isSelected: boolean): ReactNode => (
        <>
            <span className="min-w-0 truncate">{entry.name}</span>
            <UnreadMark entry={entry} isSelected={isSelected} />
        </>
    );
    const nameOf = (entry: FolderEntry): string =>
        [
            entry.name,
            entry.unreadCount > 0
                ? t('chat.inbox.unread', { count: entry.unreadCount })
                : entry.hasMarkedUnread
                  ? t('chat.inbox.marked-unread')
                  : '',
        ]
            .filter((part) => part.length > 0)
            .join(', ');
    const visible = entries.filter((_entry, index) => shown === null || shown.includes(index));
    const hidden = entries.filter((_entry, index) => shown !== null && !shown.includes(index));
    const hasHiddenUnread = hidden.some(isEntryUnread);

    return (
        <div className="relative">
            <div ref={row} role="group" aria-label={t('chat.folders.title')} className="flex gap-1.5">
                {visible.map((entry) => {
                    const isSelected = entry.id === entries[selectedIndex].id;

                    return (
                        <button
                            key={entry.id ?? 'all'}
                            type="button"
                            aria-pressed={isSelected}
                            aria-label={nameOf(entry)}
                            title={entry.name}
                            onClick={() => {
                                onSelect(entry.id);
                            }}
                            className={cn(
                                CHIP,
                                // Only the chosen one gives way, when it is longer than the row itself.
                                isSelected
                                    ? 'border-chat-accent-line bg-chat-accent-soft font-semibold text-chat-accent'
                                    : 'shrink-0 border-chat-line font-medium text-chat-muted hover:border-chat-line-strong hover:text-chat-ink',
                                FOCUS_RING,
                            )}
                        >
                            {face(entry, isSelected)}
                        </button>
                    );
                })}
                {hidden.length > 0 && (
                    <div className="ms-auto shrink-0">
                        <ChatMenu
                            label={t(hasHiddenUnread ? 'chat.folders.more-unread' : 'chat.folders.more-label')}
                            triggerClassName={cn(CHIP, 'h-8! w-auto! border-chat-line font-medium')}
                            icon={
                                <>
                                    <span>{t('chat.folders.more')}</span>
                                    {hasHiddenUnread && (
                                        <span className="h-2 w-2 shrink-0 rounded-full bg-chat-accent" />
                                    )}
                                </>
                            }
                            items={hidden.map((entry) => ({
                                key: entry.id ?? 'all',
                                label: entry.name,
                                accessibleName: nameOf(entry),
                                mark: <UnreadMark entry={entry} isSelected={false} />,
                                icon: <FolderIcon />,
                                onSelect: (): void => {
                                    onSelect(entry.id);
                                },
                            }))}
                        />
                    </div>
                )}
            </div>
            <div
                aria-hidden="true"
                className="pointer-events-none invisible absolute inset-x-0 top-0 h-0 overflow-hidden"
            >
                <div ref={ruler} className="flex w-max gap-1.5">
                    {entries.map((entry) => (
                        <span key={entry.id ?? 'all'} className={cn(CHIP, 'shrink-0 font-semibold')}>
                            {face(entry, true)}
                        </span>
                    ))}
                    <span className={cn(CHIP, 'shrink-0 font-medium')}>
                        <span>{t('chat.folders.more')}</span>
                        <span className="h-2 w-2 shrink-0" />
                    </span>
                </div>
            </div>
        </div>
    );
}

/** A square that says whether a row is chosen. The row itself is the checkbox. */
export function ChoiceMark({ isChosen }: Readonly<{ isChosen: boolean }>): React.JSX.Element {
    return (
        <span
            aria-hidden="true"
            className={cn(
                'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border',
                isChosen ? 'border-chat-accent bg-chat-accent text-chat-accent-ink' : 'border-chat-line-strong',
            )}
        >
            {isChosen && <CheckIcon className="h-3 w-3" />}
        </span>
    );
}
