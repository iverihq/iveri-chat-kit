import type { UUID } from '@iveri/contracts';
import type { ChatConversation } from '@iveri/contracts/chat';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useChatContext, useChatText } from '../provider/index.js';
import { useAnswerJoinRequest, useJoinRequests } from '../query/index.js';
import { describeError, personName } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

/** Over the thread, for a group's owners and admins: how many people wait to be let in, and the way to them. */
export function JoinRequestBar({
    conversation,
    onOpenDetails,
}: Readonly<{ conversation: ChatConversation; onOpenDetails?: () => void }>): React.JSX.Element | null {
    const t = useChatText();
    const { allowJoinApproval } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const count = conversation.joinRequestCount ?? 0;

    if (!allowJoinApproval || count === 0 || onOpenDetails === undefined) return null;

    return (
        <Pressable
            accessibilityRole="button"
            onPress={onOpenDetails}
            style={[styles.bar, { backgroundColor: c.accentSoft, borderColor: c.line }]}
        >
            <ChatText style={[styles.barText, { color: c.ink }]}>{t('chat.group.join-waiting', { count })}</ChatText>
            <ChatText style={{ color: c.muted, fontSize: 18 }}>›</ChatText>
        </Pressable>
    );
}

/** The people waiting to be let into a group, each with the two answers. Nothing while nobody waits. */
export function JoinRequestList({ conversationId }: Readonly<{ conversationId: UUID }>): React.JSX.Element | null {
    const t = useChatText();
    const { translate } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const waiting = useJoinRequests(conversationId, { enabled: true }).data ?? [];
    const answer = useAnswerJoinRequest();
    const [problem, setProblem] = useState<string | null>(null);

    if (waiting.length === 0 && problem === null) return null;

    const give = (userId: UUID, letsIn: boolean): void => {
        setProblem(null);
        answer.mutateAsync({ conversationId, userId, letsIn }).catch((error: unknown) => {
            setProblem(describeError(error, translate));
        });
    };

    return (
        <View style={[styles.section, { backgroundColor: c.surface, borderColor: c.line }]}>
            <ChatText accessibilityRole="header" style={[styles.title, { color: c.muted }]}>
                {`${t('chat.group.join-requests')} · ${waiting.length}`}
            </ChatText>
            {waiting.map(({ person }) => {
                const name = personName(person, translate);

                return (
                    <View key={person.userId} style={[styles.person, { borderBottomColor: c.line }]}>
                        <ChatText style={{ fontSize: 16, color: c.ink }} numberOfLines={1}>
                            {name}
                        </ChatText>
                        {person.handle !== null && (
                            <ChatText style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>
                                @{person.handle}
                            </ChatText>
                        )}
                        <View style={styles.answers}>
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={t('chat.group.join-approve-person', { name })}
                                disabled={answer.isPending}
                                onPress={() => {
                                    give(person.userId, true);
                                }}
                                style={[styles.answer, { backgroundColor: c.accent, borderColor: c.accent }]}
                            >
                                <ChatText style={[styles.answerText, { color: c.accentInk }]}>
                                    {t('chat.group.join-approve')}
                                </ChatText>
                            </Pressable>
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={t('chat.group.join-decline-person', { name })}
                                disabled={answer.isPending}
                                onPress={() => {
                                    give(person.userId, false);
                                }}
                                style={[styles.answer, { borderColor: c.lineStrong }]}
                            >
                                <ChatText style={[styles.answerText, { color: c.ink }]}>
                                    {t('chat.group.join-decline')}
                                </ChatText>
                            </Pressable>
                        </View>
                    </View>
                );
            })}
            {problem !== null && (
                <ChatText accessibilityRole="alert" style={[styles.problem, { color: c.critical }]}>
                    {problem}
                </ChatText>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    bar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 16,
        paddingVertical: 12,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    barText: { flex: 1, fontSize: 15, fontWeight: '600' },
    section: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, overflow: 'hidden' },
    title: { fontSize: 13, fontWeight: '600', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
    person: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
    answers: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 10 },
    answer: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderRadius: 10, paddingHorizontal: 16 },
    answerText: { fontSize: 15, fontWeight: '600' },
    problem: { paddingHorizontal: 16, paddingVertical: 12, fontSize: 14 },
});
