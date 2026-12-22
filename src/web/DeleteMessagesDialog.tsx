import type { UUID } from '@iveri/contracts';
import { useState } from 'react';

import type { ChatDeleteScope } from '../client/index.js';
import { useChatContext, useChatText } from '../provider/index.js';
import { useDeleteMessages } from '../query/index.js';
import { describeError } from '../util/index.js';

import { ChatDialog } from './ChatDialog.js';
import { DANGER_BUTTON, QUIET_BUTTON } from './style.js';

export interface DeleteMessagesDialogProps {
    conversationId: UUID;
    messageIds: UUID[];
    /** Whether each of them may be deleted for everyone. Otherwise only "for me" is offered. */
    canDeleteForEveryone: boolean;
    onDeleted: () => void;
    onClose: () => void;
}

/** Deleting everything chosen: for me, or for everyone where every one of them allows it. */
export function DeleteMessagesDialog({
    conversationId,
    messageIds,
    canDeleteForEveryone,
    onDeleted,
    onClose,
}: Readonly<DeleteMessagesDialogProps>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const deletion = useDeleteMessages(conversationId);
    // Fixed when the dialog opens: what is chosen drops out of the thread as soon as it is deleted.
    const [asked] = useState(messageIds);

    const run = (scope: ChatDeleteScope): void => {
        deletion.mutate({ messageIds: asked, scope }, { onSuccess: onDeleted });
    };

    return (
        <ChatDialog
            title={t('chat.selection.delete-title', { count: asked.length })}
            onClose={onClose}
            footer={
                <>
                    <button type="button" className={QUIET_BUTTON} onClick={onClose}>
                        {t('chat.common.cancel')}
                    </button>
                    <button
                        type="button"
                        className={canDeleteForEveryone ? QUIET_BUTTON : DANGER_BUTTON}
                        disabled={deletion.isPending}
                        onClick={() => {
                            run('me');
                        }}
                    >
                        {t('chat.action.delete-for-me')}
                    </button>
                    {canDeleteForEveryone && (
                        <button
                            type="button"
                            className={DANGER_BUTTON}
                            disabled={deletion.isPending}
                            onClick={() => {
                                run('everyone');
                            }}
                        >
                            {t('chat.action.delete-for-everyone')}
                        </button>
                    )}
                </>
            }
        >
            <p className="text-body text-chat-ink-soft">
                {t(canDeleteForEveryone ? 'chat.selection.delete-body-choice' : 'chat.selection.delete-body-me')}
            </p>
            {deletion.error !== null && (
                <p role="alert" className="mt-3 text-small text-critical">
                    {describeError(deletion.error, translate)}
                </p>
            )}
        </ChatDialog>
    );
}
