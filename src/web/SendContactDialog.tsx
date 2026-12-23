import type { UUID } from '@iveri/contracts';
import { CHAT_FORWARD_TARGETS, type ChatPersonCard } from '@iveri/contracts/chat';

import { useChatContext, useChatText } from '../provider/index.js';
import { useSendContact } from '../query/index.js';
import { describeError, handleText, publicName } from '../util/index.js';

import { ChatAvatar } from './ChatAvatar.js';
import { ConversationPickerDialog, type ConversationSendOutcome } from './ConversationPickerDialog.js';

export interface SendContactDialogProps {
    person: ChatPersonCard;
    onClose: () => void;
}

/** Choosing who a person is passed on to. Shows them by their own name: that is what everybody else will read. */
export function SendContactDialog({ person, onClose }: Readonly<SendContactDialogProps>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const sending = useSendContact();

    const send = async (conversationIds: UUID[]): Promise<ConversationSendOutcome[]> =>
        (await sending.mutateAsync({ userId: person.userId, conversationIds })).map(({ conversationId, error }) => ({
            conversationId,
            reason: error === null ? null : describeError(error, translate),
        }));

    return (
        <ConversationPickerDialog
            title={t('chat.contact.send')}
            hint={t('chat.contact.send-hint', { max: CHAT_FORWARD_TARGETS })}
            isPending={sending.isPending}
            onSend={send}
            onClose={onClose}
        >
            <div className="flex items-center gap-3 rounded-chat-control bg-chat-canvas px-3 py-2">
                <ChatAvatar name={publicName(person)} image={person.avatar} size="sm" />
                <span className="flex min-w-0 flex-col">
                    <span className="text-body font-medium break-words text-chat-ink">{publicName(person)}</span>
                    <span className="truncate text-caption text-chat-muted">{handleText(person)}</span>
                </span>
            </div>
        </ConversationPickerDialog>
    );
}
