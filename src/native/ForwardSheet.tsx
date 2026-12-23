import type { UUID } from '@iveri/contracts';
import { CHAT_FORWARD_TARGETS, type ChatMessage } from '@iveri/contracts/chat';

import { useChatContext, useChatText } from '../provider/index.js';
import { useForwardMessage, useForwardMessages } from '../query/index.js';
import { describeRefusal } from '../util/index.js';

import { ConversationPickerSheet, type NativeConversationSendOutcome } from './ConversationPickerSheet.js';

export interface ForwardSheetProps {
    /** One message, or several of one conversation. */
    messages: readonly ChatMessage[];
    /** Once everything has gone everywhere it was sent, before `onClose`. */
    onSent?: () => void;
    onClose: () => void;
}

/** Choosing up to five conversations to forward messages into, inside the thread's sheet. */
export function ForwardSheet({ messages, onSent, onClose }: Readonly<ForwardSheetProps>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const forwardOne = useForwardMessage();
    const forwardSeveral = useForwardMessages();

    const send = async (conversationIds: UUID[]): Promise<NativeConversationSendOutcome[]> => {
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
        <ConversationPickerSheet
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
        />
    );
}
