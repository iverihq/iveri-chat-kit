import type { ChatMessage, ChatPoll } from '@iveri/contracts/chat';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useChatContext, useChatText } from '../provider/index.js';
import { useClosePoll, usePollVoters, useVotePoll } from '../query/index.js';
import { describeError, nextVote, personName, pollShare } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

export interface NativePollCardProps {
    message: ChatMessage & { poll: ChatPoll };
    canVote: boolean;
}

/**
 * A poll on a phone, drawn from the same rules as the web card: tap an answer to vote (again to take it back), the
 * bars after my own vote or once it is closed, who chose what only where its author allowed it.
 */
export function PollCard({ message, canVote }: Readonly<NativePollCardProps>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const poll = message.poll;
    const vote = useVotePoll(message.conversationId);
    const close = useClosePoll(message.conversationId);
    const [isShowingVoters, setIsShowingVoters] = useState(false);
    const [isConfirmingClose, setIsConfirmingClose] = useState(false);
    const voters = usePollVoters(message.id, isShowingVoters);
    const isClosed = poll.closedAt !== null;
    const showsResults = poll.options.some((option) => option.isMine) || isClosed || !canVote;
    const isOpenToMe = canVote && !isClosed;

    return (
        <View style={styles.card}>
            <ChatText style={[styles.eyebrow, { color: c.faint }]}>
                {t(isClosed ? 'chat.poll.closed-label' : 'chat.poll.label')}
            </ChatText>
            <ChatText style={[styles.question, { color: c.ink }]}>{message.body}</ChatText>
            <ChatText style={[styles.caption, { color: c.muted }]}>
                {`${t(poll.allowsMultiple ? 'chat.poll.choose-several' : 'chat.poll.choose-one')} · ${t(
                    poll.isAnonymous ? 'chat.poll.anonymous' : 'chat.poll.public',
                )}`}
            </ChatText>
            {poll.options.map((option) => {
                const share = pollShare(option.voteCount, poll.voterCount);

                return (
                    <Pressable
                        key={option.index}
                        accessibilityRole={poll.allowsMultiple ? 'checkbox' : 'radio'}
                        accessibilityState={{ checked: option.isMine, disabled: !isOpenToMe }}
                        // The web build reads only the `aria-` form.
                        aria-checked={option.isMine}
                        accessibilityLabel={
                            showsResults
                                ? t('chat.poll.answer-with-votes', {
                                      answer: option.text,
                                      count: option.voteCount,
                                      share,
                                  })
                                : option.text
                        }
                        disabled={!isOpenToMe || vote.isPending}
                        onPress={() => {
                            vote.mutate({ messageId: message.id, optionIndexes: nextVote(poll, option.index) });
                        }}
                        style={[
                            styles.option,
                            { borderColor: option.isMine ? c.accent : c.line, backgroundColor: c.surface },
                        ]}
                    >
                        {showsResults && (
                            <View style={[styles.bar, { width: `${share}%`, backgroundColor: c.accentSoft }]} />
                        )}
                        <ChatText style={[styles.optionText, { color: c.ink }]}>
                            {`${option.isMine ? '✓ ' : ''}${option.text}`}
                        </ChatText>
                        {showsResults && (
                            <ChatText style={[styles.caption, { color: c.inkSoft }]}>{`${share}%`}</ChatText>
                        )}
                    </Pressable>
                );
            })}
            {vote.isError && (
                <ChatText accessibilityRole="alert" style={[styles.caption, { color: c.critical }]}>
                    {describeError(vote.error, translate)}
                </ChatText>
            )}
            <View style={styles.footer}>
                <ChatText style={[styles.caption, { color: c.muted }]}>
                    {t('chat.poll.voters', { count: poll.voterCount })}
                </ChatText>
                {!poll.isAnonymous && poll.voterCount > 0 && (
                    <Pressable
                        accessibilityRole="button"
                        hitSlop={8}
                        style={styles.linkTarget}
                        onPress={() => {
                            setIsShowingVoters(!isShowingVoters);
                        }}
                    >
                        <ChatText style={[styles.link, { color: c.link }]}>{t('chat.poll.see-votes')}</ChatText>
                    </Pressable>
                )}
                {poll.canClose && !isConfirmingClose && (
                    <Pressable
                        accessibilityRole="button"
                        hitSlop={8}
                        style={styles.linkTarget}
                        onPress={() => {
                            setIsConfirmingClose(true);
                        }}
                    >
                        <ChatText style={[styles.link, { color: c.muted }]}>{t('chat.poll.close')}</ChatText>
                    </Pressable>
                )}
            </View>
            {isConfirmingClose && (
                <View style={[styles.confirm, { borderColor: c.line }]}>
                    <ChatText style={[styles.caption, { color: c.inkSoft }]}>{t('chat.poll.close-body')}</ChatText>
                    <View style={styles.footer}>
                        <Pressable
                            accessibilityRole="button"
                            hitSlop={8}
                            style={styles.linkTarget}
                            onPress={() => {
                                setIsConfirmingClose(false);
                            }}
                        >
                            <ChatText style={[styles.link, { color: c.muted }]}>{t('chat.common.cancel')}</ChatText>
                        </Pressable>
                        <Pressable
                            accessibilityRole="button"
                            hitSlop={8}
                            style={styles.linkTarget}
                            disabled={close.isPending}
                            onPress={() => {
                                close.mutate(message.id, {
                                    onSettled: () => {
                                        setIsConfirmingClose(false);
                                    },
                                });
                            }}
                        >
                            <ChatText style={[styles.link, { color: c.link }]}>{t('chat.poll.close')}</ChatText>
                        </Pressable>
                    </View>
                </View>
            )}
            {isShowingVoters && voters.data !== undefined && (
                <View style={[styles.confirm, { borderColor: c.line }]}>
                    {poll.options.map((option) => {
                        const people = voters.data.options.find((entry) => entry.index === option.index)?.voters ?? [];

                        return (
                            <View key={option.index} style={styles.voters}>
                                <ChatText style={[styles.caption, { color: c.ink, fontWeight: '600' }]}>
                                    {`${option.text} · ${t('chat.poll.vote-count', { count: option.voteCount })}`}
                                </ChatText>
                                <ChatText style={[styles.caption, { color: c.inkSoft }]}>
                                    {people.length === 0
                                        ? t('chat.poll.no-votes')
                                        : people.map((person) => personName(person, translate)).join(', ')}
                                </ChatText>
                            </View>
                        );
                    })}
                </View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    card: { gap: 6, minWidth: 220 },
    eyebrow: { fontSize: 11, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
    question: { fontSize: 16, fontWeight: '600' },
    caption: { fontSize: 12 },
    option: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        borderWidth: 1,
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
        overflow: 'hidden',
    },
    bar: { position: 'absolute', left: 0, top: 0, bottom: 0 },
    optionText: { flex: 1, fontSize: 14 },
    footer: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
    linkTarget: { minHeight: 28, justifyContent: 'center' },
    link: { fontSize: 12, fontWeight: '600' },
    confirm: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, gap: 6 },
    voters: { gap: 2 },
});
