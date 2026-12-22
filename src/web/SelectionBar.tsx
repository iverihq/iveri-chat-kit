import type { UUID } from '@iveri/contracts';
import { CHAT_SELECTED_MESSAGES } from '@iveri/contracts/chat';
import type { ChatConversation, ChatMessage } from '@iveri/contracts/chat';
import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';

import { useChatText, useNow } from '../provider/index.js';
import { selectionPermissions, selectionText } from '../util/index.js';

import { DeleteMessagesDialog } from './DeleteMessagesDialog.js';
import { ForwardDialog } from './ForwardDialog.js';
import { CloseIcon, CopyIcon, ForwardMessageIcon, TrashIcon } from './icons.js';
import { cn, ICON_BUTTON, QUIET_BUTTON } from './style.js';

/** Long enough to read "Copied" before the bar goes. */
const COPIED_MS = 1_200;

export interface SelectionBarProps {
    conversation: ChatConversation;
    /** What is chosen and still there, in the order it was said. */
    selected: readonly ChatMessage[];
    /** Back to reading and writing: cancelled, or done with what was chosen. */
    onClose: () => void;
}

/**
 * What can be done with everything chosen, in the composer's place: copy, forward, delete. A button that one of the
 * chosen messages does not allow is drawn and disabled, so it comes back by itself when that message is let go.
 */
export function SelectionBar({ conversation, selected, onClose }: Readonly<SelectionBarProps>): React.JSX.Element {
    const t = useChatText();
    const now = useNow();
    const [dialog, setDialog] = useState<'forward' | 'delete' | null>(null);
    const [copied, setCopied] = useState(false);
    const bar = useRef<HTMLDivElement>(null);
    const permissions = selectionPermissions(selected, conversation, now);

    // The menu that opened this is gone with its message's toolbar, and focus must not go with it.
    useEffect(() => {
        bar.current?.focus();
    }, []);

    useEffect(() => {
        if (!copied) return undefined;
        const timer = setTimeout(onClose, COPIED_MS);

        return (): void => {
            clearTimeout(timer);
        };
    }, [copied, onClose]);

    useEffect(() => {
        if (dialog !== null) return undefined;
        const onKeyDown = (event: KeyboardEvent): void => {
            if (event.key === 'Escape' && !event.defaultPrevented) onClose();
        };
        document.addEventListener('keydown', onKeyDown);

        return (): void => {
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [dialog, onClose]);

    const copy = (): void => {
        void navigator.clipboard
            .writeText(selectionText(selected))
            .then(() => {
                setCopied(true);
            })
            .catch(() => undefined);
    };

    const action = (
        label: string,
        icon: ReactNode,
        isAllowed: boolean,
        onClick: () => void,
        tone?: 'danger',
    ): React.JSX.Element => (
        <button
            type="button"
            aria-label={label}
            title={label}
            disabled={!isAllowed}
            onClick={onClick}
            className={cn(QUIET_BUTTON, 'px-3', tone === 'danger' && 'text-critical')}
        >
            {icon}
            <span className="max-sm:hidden">{label}</span>
        </button>
    );

    return (
        <div
            ref={bar}
            role="toolbar"
            aria-label={t('chat.selection.label')}
            tabIndex={-1}
            className="flex min-h-16 items-center gap-2 border-t border-chat-line bg-chat-surface px-3 py-2.5 outline-hidden sm:px-5"
        >
            <button type="button" aria-label={t('chat.selection.cancel')} onClick={onClose} className={ICON_BUTTON}>
                <CloseIcon />
            </button>
            <p role="status" className="min-w-0 flex-1 text-label font-semibold text-chat-ink">
                {copied ? t('chat.action.copied') : t('chat.selection.count', { count: selected.length })}
                {!copied && selected.length >= CHAT_SELECTED_MESSAGES && (
                    <span className="block text-caption font-normal text-chat-muted">
                        {t('chat.selection.full', { max: CHAT_SELECTED_MESSAGES })}
                    </span>
                )}
            </p>
            {action(t('chat.action.copy'), <CopyIcon className="h-4.5 w-4.5" />, permissions.canCopy, copy)}
            {action(
                t('chat.action.forward'),
                <ForwardMessageIcon className="h-4.5 w-4.5" />,
                permissions.canForward,
                () => {
                    setDialog('forward');
                },
            )}
            {action(
                t('chat.delete-message.confirm'),
                <TrashIcon className="h-4.5 w-4.5" />,
                permissions.canDeleteForMe,
                () => {
                    setDialog('delete');
                },
                'danger',
            )}
            {dialog === 'forward' && (
                <ForwardDialog
                    messages={selected}
                    onSent={onClose}
                    onClose={() => {
                        setDialog(null);
                    }}
                />
            )}
            {dialog === 'delete' && (
                <DeleteMessagesDialog
                    conversationId={conversation.id}
                    messageIds={selected.map((message): UUID => message.id)}
                    canDeleteForEveryone={permissions.canDeleteForEveryone}
                    onDeleted={onClose}
                    onClose={() => {
                        setDialog(null);
                    }}
                />
            )}
        </div>
    );
}
