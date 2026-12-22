import { ChatEventAnswer } from '@iveri/contracts/chat';
import type { ChatEvent, ChatEventAnswers, ChatEventGuest, ChatMessage } from '@iveri/contracts/chat';
import { StyleSheet, View } from 'react-native';

import { useChatContext, useChatText } from '../provider/index.js';
import { useEventAnswers } from '../query/index.js';
import { EVENT_ANSWERS } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { FolderSheetModal } from './FolderSheets.js';
import { useChatNative } from './native-context.js';
import { Sheet, SheetAction } from './Sheet.js';

export interface EventAnswersSheetProps {
    message: ChatMessage & { event: ChatEvent };
    onClose: () => void;
}

function guestsWho(answers: ChatEventAnswers, answer: ChatEventAnswer): readonly ChatEventGuest[] {
    if (answer === ChatEventAnswer.GOING) return answers.going;

    return answer === ChatEventAnswer.MAYBE ? answers.maybe : answers.notGoing;
}

/** Who is coming, who may come and who is not, by name, on a phone. */
export function EventAnswersSheet({ message, onClose }: Readonly<EventAnswersSheetProps>): React.JSX.Element {
    const t = useChatText();
    const { locale } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const answers = useEventAnswers(message.id);

    return (
        <FolderSheetModal onClose={onClose}>
            <Sheet
                isLong
                title={t('chat.event.see-answers')}
                problem={answers.isError ? t('chat.event.answers-failed') : null}
                actions={
                    <>
                        {answers.isError && (
                            <SheetAction
                                label={t('chat.common.retry')}
                                onPress={() => {
                                    void answers.refetch();
                                }}
                            />
                        )}
                        <SheetAction label={t('chat.common.close')} onPress={onClose} />
                    </>
                }
            >
                <ChatText style={[styles.name, { color: c.ink, fontWeight: '600' }]}>{message.body}</ChatText>
                {answers.isLoading && (
                    <ChatText style={[styles.caption, { color: c.muted }]}>{t('chat.common.loading')}</ChatText>
                )}
                {answers.data !== undefined &&
                    EVENT_ANSWERS.map(({ answer, labelKey }) => {
                        const guests = guestsWho(answers.data, answer);

                        return (
                            <View key={answer} style={styles.group}>
                                <ChatText accessibilityRole="header" style={[styles.heading, { color: c.ink }]}>
                                    {`${t(labelKey)} · ${new Intl.NumberFormat(locale).format(guests.length)}`}
                                </ChatText>
                                {guests.length === 0 && (
                                    <ChatText style={[styles.caption, { color: c.muted }]}>
                                        {t('chat.event.no-answers')}
                                    </ChatText>
                                )}
                                {guests.map((guest) => (
                                    <ChatText key={guest.userId} style={[styles.name, { color: c.inkSoft }]}>
                                        {guest.isMe ? t('chat.common.you') : guest.displayName}
                                    </ChatText>
                                ))}
                            </View>
                        );
                    })}
            </Sheet>
        </FolderSheetModal>
    );
}

const styles = StyleSheet.create({
    group: { gap: 4, paddingTop: 4 },
    heading: { fontSize: 15, fontWeight: '600' },
    name: { fontSize: 16, lineHeight: 22 },
    caption: { fontSize: 13, lineHeight: 18 },
});
