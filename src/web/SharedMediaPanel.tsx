import type { UUID } from '@iveri/contracts';
import { ChatAttachmentKind } from '@iveri/contracts/chat';
import type { ChatSharedMediaItem } from '@iveri/contracts/chat';
import { useId, useState, type KeyboardEvent } from 'react';

import type { ChatKitMessageKey } from '../i18n/index.js';
import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useSharedMedia } from '../query/index.js';
import { formatByteSize, formatInboxTime, sharedMediaSender } from '../util/index.js';

import { BackIcon, DownloadIcon, FileIcon } from './icons.js';
import { cn, FOCUS_RING, ICON_BUTTON, QUIET_BUTTON } from './style.js';
import { usePanelFocus } from './use-panel-focus.js';
import { VoiceNotePlayer } from './VoiceNotePlayer.js';

const TABS: readonly { kind: ChatAttachmentKind; labelKey: ChatKitMessageKey; emptyKey: ChatKitMessageKey }[] = [
    { kind: ChatAttachmentKind.PHOTO, labelKey: 'chat.media.tab.photo', emptyKey: 'chat.media.empty.photo' },
    { kind: ChatAttachmentKind.VOICE, labelKey: 'chat.media.tab.voice', emptyKey: 'chat.media.empty.voice' },
    { kind: ChatAttachmentKind.FILE, labelKey: 'chat.media.tab.file', emptyKey: 'chat.media.empty.file' },
];

export interface SharedMediaPanelProps {
    conversationId: UUID;
    onBack: () => void;
    onOpenMessage: (seq: number) => void;
}

interface ItemProps {
    item: ChatSharedMediaItem;
    onOpenMessage: (seq: number) => void;
}

/** Who sent it and when, in one line, for a caption or a photograph's name. */
function useItemLine(item: ChatSharedMediaItem): { name: string; when: string } {
    const { translate, locale, timeZone } = useChatContext();
    const now = useNow();

    return {
        name: sharedMediaSender(item, translate),
        when: formatInboxTime(item.sentAt, translate, { locale, timeZone, now }),
    };
}

function PhotoTile({ item, onOpenMessage }: Readonly<ItemProps>): React.JSX.Element {
    const t = useChatText();
    const line = useItemLine(item);

    return (
        <li>
            <button
                type="button"
                aria-label={t('chat.media.photo-label', line)}
                onClick={() => {
                    onOpenMessage(item.seq);
                }}
                className={cn(
                    'block aspect-square w-full overflow-hidden rounded-chat-control bg-chat-raised transition-opacity duration-fast hover:opacity-90',
                    FOCUS_RING,
                )}
            >
                <img
                    src={item.attachment.thumbnailUrl ?? item.attachment.url}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                />
            </button>
        </li>
    );
}

/** A voice note or a file: played or downloaded here, with the way to its message beneath. */
function MediaRow({ item, onOpenMessage }: Readonly<ItemProps>): React.JSX.Element {
    const t = useChatText();
    const { locale } = useChatContext();
    const line = useItemLine(item);
    const { attachment } = item;

    return (
        <li className="flex flex-col gap-1 border-b border-chat-line py-2.5 last:border-b-0">
            {attachment.kind === ChatAttachmentKind.VOICE ? (
                <VoiceNotePlayer attachment={attachment} isOwn={item.isOwn} />
            ) : (
                <a
                    href={attachment.url}
                    download={attachment.fileName}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={t('chat.message.download', { name: attachment.fileName })}
                    className={cn(
                        'flex min-w-0 items-center gap-3 rounded-chat-control p-1 hover:bg-chat-raised',
                        FOCUS_RING,
                    )}
                >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-chat-control bg-chat-accent-soft text-chat-accent">
                        <FileIcon />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                        <span title={attachment.fileName} className="truncate text-label font-medium text-chat-ink">
                            {attachment.fileName}
                        </span>
                        <span className="text-caption text-chat-muted tabular-nums">
                            {formatByteSize(attachment.sizeBytes, locale)}
                        </span>
                    </span>
                    <DownloadIcon className="h-4.5 w-4.5 shrink-0 text-chat-muted" />
                </a>
            )}
            <span className="flex flex-wrap items-center gap-x-3 px-1 text-caption text-chat-muted">
                <span className="[overflow-wrap:anywhere]">
                    {line.name} · {line.when}
                </span>
                <button
                    type="button"
                    onClick={() => {
                        onOpenMessage(item.seq);
                    }}
                    className={cn('rounded-xs py-1 font-medium text-chat-accent hover:underline', FOCUS_RING)}
                >
                    {t('chat.media.show-in-chat')}
                </button>
            </span>
        </li>
    );
}

function MediaList({
    conversationId,
    tab,
    onOpenMessage,
}: Readonly<{
    conversationId: UUID;
    tab: (typeof TABS)[number];
    onOpenMessage: (seq: number) => void;
}>): React.JSX.Element {
    const t = useChatText();
    const media = useSharedMedia(conversationId, tab.kind);

    if (media.isLoading) {
        return (
            <p role="status" className="py-10 text-center text-small text-chat-muted">
                {t('chat.common.loading')}
            </p>
        );
    }
    if (media.isError && media.items.length === 0) {
        return (
            <div role="alert" className="flex flex-col items-center gap-3 py-10 text-center">
                <p className="text-small text-chat-ink-soft">{t('chat.media.failed')}</p>
                <button type="button" className={QUIET_BUTTON} onClick={media.refetch}>
                    {t('chat.common.retry')}
                </button>
            </div>
        );
    }
    if (media.items.length === 0) {
        return <p className="py-10 text-center text-small text-chat-muted">{t(tab.emptyKey)}</p>;
    }

    return (
        <>
            {tab.kind === ChatAttachmentKind.PHOTO ? (
                <ul className="grid grid-cols-3 gap-1">
                    {media.items.map((item) => (
                        <PhotoTile key={item.attachment.id} item={item} onOpenMessage={onOpenMessage} />
                    ))}
                </ul>
            ) : (
                <ul className="flex flex-col">
                    {media.items.map((item) => (
                        <MediaRow key={item.attachment.id} item={item} onOpenMessage={onOpenMessage} />
                    ))}
                </ul>
            )}
            {media.hasMore && (
                <div className="flex justify-center pt-4">
                    <button
                        type="button"
                        className={QUIET_BUTTON}
                        disabled={media.isLoadingMore}
                        onClick={media.loadMore}
                    >
                        {t('chat.common.show-more')}
                    </button>
                </div>
            )}
        </>
    );
}

/**
 * What was shared in a conversation, over its details: photographs as a grid, voice notes and files as lists, newest
 * first. Exactly what the reader may see in the thread, since `chat-api` reads it through the same rule. A photograph
 * opens the conversation at the message it came in; a voice note plays and a file downloads here, each with its own
 * way to its message.
 */
export function SharedMediaPanel({
    conversationId,
    onBack,
    onOpenMessage,
}: Readonly<SharedMediaPanelProps>): React.JSX.Element {
    const title = usePanelFocus(true);
    const t = useChatText();
    const [kind, setKind] = useState<ChatAttachmentKind>(ChatAttachmentKind.PHOTO);
    const panelId = useId();
    const tab = TABS.find((candidate) => candidate.kind === kind) ?? TABS[0];

    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
        event.preventDefault();
        const step = event.key === 'ArrowRight' ? 1 : -1;
        const next = (TABS.indexOf(tab) + step + TABS.length) % TABS.length;
        setKind(TABS[next].kind);
        event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[next].focus();
    };

    return (
        <aside className="flex h-full min-h-0 flex-col bg-chat-surface">
            <div className="flex items-center gap-2 border-b border-chat-line px-4 py-3">
                <button type="button" aria-label={t('chat.media.back')} onClick={onBack} className={ICON_BUTTON}>
                    <BackIcon />
                </button>
                <h2
                    ref={title}
                    tabIndex={-1}
                    className="min-w-0 flex-1 outline-hidden [overflow-wrap:break-word] hyphens-auto leading-tight font-chat-display text-h3 font-semibold text-chat-ink"
                >
                    {t('chat.media.title')}
                </h2>
            </div>
            <div
                role="tablist"
                aria-label={t('chat.media.tabs')}
                onKeyDown={onKeyDown}
                className="flex gap-1 border-b border-chat-line px-3 pt-2"
            >
                {TABS.map((candidate) => {
                    const isSelected = candidate.kind === kind;

                    return (
                        <button
                            key={candidate.kind}
                            type="button"
                            role="tab"
                            aria-selected={isSelected}
                            aria-controls={panelId}
                            tabIndex={isSelected ? 0 : -1}
                            onClick={() => {
                                setKind(candidate.kind);
                            }}
                            className={cn(
                                'min-h-10 flex-1 border-b-2 px-1 text-label [overflow-wrap:break-word]',
                                isSelected
                                    ? 'border-chat-accent font-semibold text-chat-accent'
                                    : 'border-transparent text-chat-muted hover:text-chat-ink',
                                FOCUS_RING,
                            )}
                        >
                            {t(candidate.labelKey)}
                        </button>
                    );
                })}
            </div>
            <div
                id={panelId}
                role="tabpanel"
                aria-label={t(tab.labelKey)}
                className="min-h-0 flex-1 overflow-y-auto p-4"
            >
                <MediaList key={kind} conversationId={conversationId} tab={tab} onOpenMessage={onOpenMessage} />
            </div>
        </aside>
    );
}
