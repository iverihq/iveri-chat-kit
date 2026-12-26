import type { Nullable, UUID } from '@iveri/contracts';
import type { ChatParticipant } from '@iveri/contracts/chat';
import { useState } from 'react';

import { useChatContext, useChatText } from '../provider/index.js';
import { useRemoveChatMember } from '../query/index.js';
import { describeError, personName } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';
import { Sheet, SheetAction } from './Sheet.js';

/** The question before somebody is taken out of a group. `hasLinks` where the group can be joined by an invitation link. */
export function RemoveMemberSheet({
    conversationId,
    member,
    hasLinks,
    onClose,
}: Readonly<{
    conversationId: UUID;
    member: ChatParticipant;
    hasLinks: boolean;
    onClose: () => void;
}>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const { theme } = useChatNative();
    const removeMember = useRemoveChatMember();
    const [problem, setProblem] = useState<Nullable<string>>(null);

    const remove = async (): Promise<void> => {
        setProblem(null);
        try {
            await removeMember.mutateAsync({ conversationId, userId: member.userId });
            onClose();
        } catch (error: unknown) {
            setProblem(describeError(error, translate));
        }
    };

    return (
        <Sheet
            title={t('chat.group.remove-title', { name: personName(member, translate) })}
            problem={problem}
            actions={
                <>
                    <SheetAction label={t('chat.common.cancel')} onPress={onClose} />
                    <SheetAction
                        label={t('chat.group.remove')}
                        tone="danger"
                        disabled={removeMember.isPending}
                        onPress={() => {
                            void remove();
                        }}
                    />
                </>
            }
        >
            <ChatText style={{ color: theme.color.inkSoft, fontSize: 15, lineHeight: 21 }}>
                {t(hasLinks ? 'chat.group.remove-body-links' : 'chat.group.remove-body')}
            </ChatText>
        </Sheet>
    );
}
