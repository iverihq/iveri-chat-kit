import type { UUID } from '@iveri/contracts';
import {
    CHAT_POLL_MAX_OPTIONS,
    CHAT_POLL_MIN_OPTIONS,
    CHAT_POLL_OPTION_MAX_LENGTH,
    CHAT_POLL_QUESTION_MAX_LENGTH,
} from '@iveri/contracts/chat';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';

import { createClientMessageId } from '../client/index.js';
import { useChatContext, useChatText } from '../provider/index.js';
import { useSendPoll } from '../query/index.js';
import { describeError, pollDraftAnswers, pollDraftProblem } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

interface DraftAnswer {
    key: string;
    text: string;
}

const newAnswer = (): DraftAnswer => ({ key: createClientMessageId(), text: '' });

export interface CreatePollModalProps {
    conversationId: UUID;
    onClose: () => void;
}

/** Writing a poll on a phone: the same rules as the web dialog, in a sheet over the thread. */
export function CreatePollModal({ conversationId, onClose }: Readonly<CreatePollModalProps>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const send = useSendPoll(conversationId);
    const [question, setQuestion] = useState('');
    const [answers, setAnswers] = useState<DraftAnswer[]>(() => [newAnswer(), newAnswer()]);
    const [allowsMultiple, setAllowsMultiple] = useState(false);
    const [showsVoters, setShowsVoters] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);
    const [clientMessageId] = useState(createClientMessageId);

    const submit = async (): Promise<void> => {
        const texts = answers.map((answer) => answer.text);
        const key = pollDraftProblem(question, texts);
        if (key !== null) {
            setProblem(t(key, { max: CHAT_POLL_MAX_OPTIONS, min: CHAT_POLL_MIN_OPTIONS }));

            return;
        }
        setProblem(null);
        try {
            await send.mutateAsync({
                clientMessageId,
                question: question.trim(),
                options: pollDraftAnswers(texts),
                allowsMultiple,
                isAnonymous: !showsVoters,
            });
            onClose();
        } catch (error: unknown) {
            setProblem(describeError(error, translate));
        }
    };

    const input = [styles.input, { borderColor: c.line, color: c.ink }];

    return (
        <Modal visible transparent animationType="slide" onRequestClose={onClose}>
            <Pressable accessibilityLabel={t('chat.common.close')} style={styles.scrim} onPress={onClose} />
            <View
                style={[
                    styles.sheet,
                    {
                        backgroundColor: c.surface,
                        borderTopLeftRadius: theme.radius.panel,
                        borderTopRightRadius: theme.radius.panel,
                    },
                ]}
            >
                <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                    <ChatText style={[styles.title, { color: c.ink }]}>{t('chat.poll.create.title')}</ChatText>
                    <ChatText style={[styles.label, { color: c.inkSoft }]}>{t('chat.poll.create.question')}</ChatText>
                    <TextInput
                        value={question}
                        onChangeText={setQuestion}
                        multiline
                        maxLength={CHAT_POLL_QUESTION_MAX_LENGTH}
                        accessibilityLabel={t('chat.poll.create.question')}
                        style={input}
                    />
                    <ChatText style={[styles.label, { color: c.inkSoft }]}>{t('chat.poll.create.answers')}</ChatText>
                    {answers.map((answer, index) => (
                        <View key={answer.key} style={styles.answerRow}>
                            <TextInput
                                value={answer.text}
                                maxLength={CHAT_POLL_OPTION_MAX_LENGTH}
                                accessibilityLabel={t('chat.poll.create.answer', { number: index + 1 })}
                                placeholder={t('chat.poll.create.answer', { number: index + 1 })}
                                placeholderTextColor={c.faint}
                                onChangeText={(value) => {
                                    setAnswers((current) =>
                                        current.map((entry) =>
                                            entry.key === answer.key ? { ...entry, text: value } : entry,
                                        ),
                                    );
                                }}
                                style={[input, styles.answerInput]}
                            />
                            {answers.length > CHAT_POLL_MIN_OPTIONS && (
                                <Pressable
                                    accessibilityRole="button"
                                    accessibilityLabel={t('chat.poll.create.remove-answer', { number: index + 1 })}
                                    onPress={() => {
                                        setAnswers((current) => current.filter((entry) => entry.key !== answer.key));
                                    }}
                                    style={styles.remove}
                                >
                                    <ChatText style={{ color: c.muted }}>✕</ChatText>
                                </Pressable>
                            )}
                        </View>
                    ))}
                    {answers.length < CHAT_POLL_MAX_OPTIONS && (
                        <Pressable
                            accessibilityRole="button"
                            onPress={() => {
                                setAnswers((current) => [...current, newAnswer()]);
                            }}
                        >
                            <ChatText
                                style={[styles.label, { color: c.link }]}
                            >{`＋ ${t('chat.poll.create.add-answer')}`}</ChatText>
                        </Pressable>
                    )}
                    <View style={styles.switchRow}>
                        <ChatText style={[styles.switchText, { color: c.ink }]}>
                            {t('chat.poll.create.allow-several')}
                        </ChatText>
                        <Switch
                            accessibilityLabel={t('chat.poll.create.allow-several')}
                            value={allowsMultiple}
                            onValueChange={setAllowsMultiple}
                        />
                    </View>
                    <View style={styles.switchRow}>
                        <View style={styles.switchText}>
                            <ChatText style={{ color: c.ink }}>{t('chat.poll.create.show-voters')}</ChatText>
                            <ChatText style={[styles.caption, { color: c.muted }]}>
                                {t('chat.poll.create.show-voters-hint')}
                            </ChatText>
                        </View>
                        <Switch
                            accessibilityLabel={t('chat.poll.create.show-voters')}
                            value={showsVoters}
                            onValueChange={setShowsVoters}
                        />
                    </View>
                    {problem !== null && (
                        <ChatText accessibilityRole="alert" style={[styles.caption, { color: c.critical }]}>
                            {problem}
                        </ChatText>
                    )}
                    <View style={styles.actions}>
                        <Pressable accessibilityRole="button" onPress={onClose} style={styles.button}>
                            <ChatText style={{ color: c.ink, fontSize: 16 }}>{t('chat.common.cancel')}</ChatText>
                        </Pressable>
                        <Pressable
                            accessibilityRole="button"
                            disabled={send.isPending}
                            onPress={() => {
                                void submit();
                            }}
                            style={[styles.button, { backgroundColor: c.accent, opacity: send.isPending ? 0.5 : 1 }]}
                        >
                            <ChatText style={{ color: c.accentInk, fontSize: 16, fontWeight: '600' }}>
                                {t('chat.poll.create.send')}
                            </ChatText>
                        </Pressable>
                    </View>
                </ScrollView>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    scrim: { flex: 1, backgroundColor: 'rgba(17, 23, 41, 0.4)' },
    sheet: { maxHeight: '85%' },
    body: { padding: 20, gap: 10 },
    title: { fontSize: 18, fontWeight: '600' },
    label: { fontSize: 14, fontWeight: '500' },
    caption: { fontSize: 12 },
    input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
    answerRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    answerInput: { flex: 1 },
    remove: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
    switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    switchText: { flex: 1 },
    actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, paddingTop: 6 },
    button: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 },
});
