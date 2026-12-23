import type { UUID } from '@iveri/contracts';
import { CHAT_FORWARD_TARGETS, type ChatPersonCard } from '@iveri/contracts/chat';
import { StyleSheet, View } from 'react-native';

import { useChatContext, useChatText } from '../provider/index.js';
import { useSendContact } from '../query/index.js';
import { describeError, publicName } from '../util/index.js';

import { ConversationPickerSheet, type NativeConversationSendOutcome } from './ConversationPickerSheet.js';
import { FolderSheetModal } from './FolderSheets.js';
import { useChatNative } from './native-context.js';

export interface SendContactSheetProps {
    person: ChatPersonCard;
    onClose: () => void;
}

/** Choosing who a person is passed on to, from their own screen. */
export function SendContactSheet({ person, onClose }: Readonly<SendContactSheetProps>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const { theme } = useChatNative();
    const sending = useSendContact();

    const send = async (conversationIds: UUID[]): Promise<NativeConversationSendOutcome[]> =>
        (await sending.mutateAsync({ userId: person.userId, conversationIds })).map(({ conversationId, error }) => ({
            conversationId,
            reason: error === null ? null : describeError(error, translate),
        }));

    return (
        <FolderSheetModal onClose={onClose}>
            <View
                style={[
                    styles.sheet,
                    {
                        backgroundColor: theme.color.surface,
                        borderTopLeftRadius: theme.radius.panel,
                        borderTopRightRadius: theme.radius.panel,
                    },
                ]}
            >
                <ConversationPickerSheet
                    title={`${t('chat.contact.send')}: ${publicName(person)}`}
                    hint={t('chat.contact.send-hint', { max: CHAT_FORWARD_TARGETS })}
                    isPending={sending.isPending}
                    onSend={send}
                    onClose={onClose}
                />
            </View>
        </FolderSheetModal>
    );
}

const styles = StyleSheet.create({ sheet: { paddingTop: 16, paddingBottom: 28 } });
