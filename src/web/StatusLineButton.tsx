import { useState } from 'react';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useChatProfile } from '../query/index.js';
import { activeStatusLine, statusLineText, statusLineUntil } from '../util/index.js';

import { EditIcon } from './icons.js';
import { StatusLineDialog } from './StatusLineDialog.js';
import { cn, FOCUS_RING } from './style.js';

export interface StatusLineButtonProps {
    className?: string;
}

/**
 * My own status, for wherever the app shows me to myself: what it says and until when, or an invitation to set one.
 * Pressing it opens the dialog. Draws nothing without `allowStatusLine` or outside Baasi's own network.
 */
export function StatusLineButton({ className }: Readonly<StatusLineButtonProps>): React.JSX.Element | null {
    const t = useChatText();
    const { translate, locale, timeZone, allowStatusLine } = useChatContext();
    const now = useNow();
    const profile = useChatProfile();
    const [isOpen, setIsOpen] = useState(false);
    if (!allowStatusLine || profile.data?.isNetwork !== true) return null;

    const line = activeStatusLine(profile.data.statusLine, now);
    const until = line === null ? null : statusLineUntil(line, translate, { locale, timeZone, now });

    return (
        <>
            <button
                type="button"
                aria-label={line === null ? undefined : t('chat.status-line.change', { text: statusLineText(line) })}
                onClick={() => {
                    setIsOpen(true);
                }}
                className={cn(
                    'flex min-h-11 w-full items-center gap-2 rounded-chat-control border border-chat-line bg-chat-surface px-3 py-1.5 text-start transition-colors duration-fast hover:border-chat-line-strong hover:bg-chat-raised',
                    FOCUS_RING,
                    className,
                )}
            >
                <span className="flex min-w-0 flex-1 flex-col">
                    <span
                        className={cn(
                            'text-small break-words [overflow-wrap:anywhere]',
                            line === null ? 'text-chat-muted' : 'font-medium text-chat-ink',
                        )}
                    >
                        {line === null ? t('chat.status-line.set') : statusLineText(line)}
                    </span>
                    {until !== null && <span className="text-caption text-chat-muted">{until}</span>}
                </span>
                <EditIcon className="h-4 w-4 shrink-0 text-chat-muted" />
            </button>
            {isOpen && (
                <StatusLineDialog
                    current={line}
                    onClose={() => {
                        setIsOpen(false);
                    }}
                />
            )}
        </>
    );
}
