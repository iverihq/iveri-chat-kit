import type { UUID } from '@iveri/contracts';
import type { ChatChecklistEntry } from '@iveri/contracts/chat';

import { useChatContext, useChatText } from '../provider/index.js';
import { useChecklists } from '../query/index.js';
import { formatNumber } from '../util/index.js';

import { cn, FOCUS_RING, QUIET_BUTTON } from './style.js';

export interface ChecklistListProps {
    conversationId: UUID;
    /** Opens the conversation at the list. Without it the lists are only read. */
    onOpen?: (entry: ChatChecklistEntry) => void;
}

/** A conversation's shared lists, newest first, with how much of each is done. Pressing one opens it in its thread. */
export function ChecklistList({ conversationId, onOpen }: Readonly<ChecklistListProps>): React.JSX.Element {
    const t = useChatText();
    const { locale } = useChatContext();
    const checklists = useChecklists(conversationId);

    if (checklists.isError) {
        return (
            <div role="alert" className="flex flex-col items-center gap-3 px-6 py-6 text-center">
                <p className="text-small text-chat-ink-soft">{t('chat.checklist.list-failed')}</p>
                <button
                    type="button"
                    className={QUIET_BUTTON}
                    onClick={() => {
                        void checklists.refetch();
                    }}
                >
                    {t('chat.common.retry')}
                </button>
            </div>
        );
    }

    if (checklists.data === undefined) {
        return <p className="px-3 py-4 text-small text-chat-muted">{t('chat.common.loading')}</p>;
    }

    if (checklists.data.checklists.length === 0) {
        return <p className="text-small text-chat-muted">{t('chat.checklist.group-empty')}</p>;
    }

    return (
        <ul className="flex flex-col gap-0.5">
            {checklists.data.checklists.map((entry) => (
                <li key={entry.messageId}>
                    <button
                        type="button"
                        disabled={onOpen === undefined}
                        onClick={() => {
                            onOpen?.(entry);
                        }}
                        className={cn(
                            'flex w-full flex-col gap-0.5 rounded-chat-card px-3 py-2 text-start transition-colors duration-fast enabled:hover:bg-chat-raised',
                            FOCUS_RING,
                        )}
                    >
                        <span className="line-clamp-2 text-label font-semibold break-words text-chat-ink">
                            {entry.title}
                        </span>
                        <span className="text-caption text-chat-muted tabular-nums">
                            {t('chat.checklist.progress', {
                                done: formatNumber(entry.doneCount, locale),
                                total: formatNumber(entry.itemCount, locale),
                            })}
                        </span>
                    </button>
                </li>
            ))}
        </ul>
    );
}
