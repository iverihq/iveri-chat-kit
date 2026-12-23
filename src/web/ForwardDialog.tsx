import type { UUID } from '@iveri/contracts';
import { CHAT_FORWARD_TARGETS, type ChatMessage } from '@iveri/contracts/chat';

import { useChatContext, useChatText } from '../provider/index.js';
import { useForwardMessage, useForwardMessages } from '../query/index.js';
import { describeRefusal, messageExcerpt } from '../util/index.js';

import { ConversationPickerDialog, type ConversationSendOutcome } from './ConversationPickerDialog.js';
import { cn } from './style.js';

export interface ForwardDialogProps {
    /** One message, or several of one conversation. */
    messages: readonly ChatMessage[];
    /** Once everything has gone everywhere it was sent, before `onClose`. */
    onSent?: () => void;
    onClose: () => void;
}

/** How many of the chosen messages are quoted above the list; the title says how many there are. */
const QUOTED_MESSAGES = 3;

/**
 * Choosing where messages go. They go as mine, marked forwarded, never naming who first wrote them, which the dialog
 * says before it is sent.
 */
export function ForwardDialog({ messages, onSent, onClose }: Readonly<ForwardDialogProps>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const forwardOne = useForwardMessage();
    const forwardSeveral = useForwardMessages();

    const send = async (conversationIds: UUID[]): Promise<ConversationSendOutcome[]> => {
        const outcomes =
            messages.length === 1
                ? (await forwardOne.mutateAsync({ messageId: messages[0].id, conversationIds })).results
                : await forwardSeveral.mutateAsync({
                      messageIds: messages.map((message) => message.id),
                      conversationIds,
                  });

        return outcomes.map(({ conversationId, refusal }) => ({
            conversationId,
            reason: refusal === null ? null : describeRefusal(refusal, translate),
        }));
    };

    return (
        <ConversationPickerDialog
            title={
                messages.length === 1
                    ? t('chat.forward.title')
                    : t('chat.forward.title-many', { count: messages.length })
            }
            hint={t('chat.forward.hint', { max: CHAT_FORWARD_TARGETS })}
            isPending={forwardOne.isPending || forwardSeveral.isPending}
            onSend={send}
            onSent={onSent}
            onClose={onClose}
        >
            <blockquote className="rounded-chat-control border-s-[3px] border-chat-line-strong bg-chat-canvas px-3 py-2 text-small text-chat-ink-soft">
                {messages.slice(0, QUOTED_MESSAGES).map((message) => (
                    <span
                        key={message.id}
                        className={cn('break-words', messages.length === 1 ? 'line-clamp-3' : 'line-clamp-1')}
                    >
                        {messageExcerpt(message, translate)}
                    </span>
                ))}
                {messages.length > QUOTED_MESSAGES && <span aria-hidden="true">…</span>}
            </blockquote>
        </ConversationPickerDialog>
    );
}
