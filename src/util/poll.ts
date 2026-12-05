import type { Nullable } from '@iveri/contracts';
import {
    CHAT_POLL_MAX_OPTIONS,
    CHAT_POLL_MIN_OPTIONS,
    CHAT_POLL_OPTION_MAX_LENGTH,
    CHAT_POLL_QUESTION_MAX_LENGTH,
    type ChatPoll,
} from '@iveri/contracts/chat';

import type { ChatKitMessageKey } from '../i18n/index.js';

/** What choosing an answer sends: one answer replaces mine, several toggle it, and choosing mine again takes it back. */
export function nextVote(poll: Pick<ChatPoll, 'options' | 'allowsMultiple'>, index: number): number[] {
    const mine = poll.options.filter((option) => option.isMine).map((option) => option.index);

    if (!poll.allowsMultiple) return mine.includes(index) ? [] : [index];

    return (mine.includes(index) ? mine.filter((chosen) => chosen !== index) : [...mine, index]).sort((a, b) => a - b);
}

/** The poll as it will read once my vote lands, drawn at once and put back if `chat-api` refuses. */
export function applyMyVote(poll: ChatPoll, chosen: readonly number[]): ChatPoll {
    const hadVoted = poll.options.some((option) => option.isMine);
    const options = poll.options.map((option) => {
        const isMine = chosen.includes(option.index);

        return { ...option, isMine, voteCount: option.voteCount - (option.isMine ? 1 : 0) + (isMine ? 1 : 0) };
    });

    return { ...poll, options, voterCount: poll.voterCount - (hadVoted ? 1 : 0) + (chosen.length > 0 ? 1 : 0) };
}

/** An answer's share of the people who voted, as a whole percentage; nothing to share before anybody has. */
export function pollShare(voteCount: number, voterCount: number): number {
    return voterCount === 0 ? 0 : Math.round((voteCount / voterCount) * 100);
}

/** Why a poll being written cannot be sent yet, as a key the form shows, or null when it can. */
export function pollDraftProblem(question: string, options: readonly string[]): Nullable<ChatKitMessageKey> {
    const answers = options.map((option) => option.trim()).filter((option) => option.length > 0);

    if (question.trim().length === 0) return 'chat.poll.create.need-question';
    if (question.trim().length > CHAT_POLL_QUESTION_MAX_LENGTH) return 'chat.poll.create.question-too-long';
    if (answers.length < CHAT_POLL_MIN_OPTIONS) return 'chat.poll.create.need-answers';
    if (answers.length > CHAT_POLL_MAX_OPTIONS) return 'chat.poll.create.too-many-answers';
    if (answers.some((answer) => answer.length > CHAT_POLL_OPTION_MAX_LENGTH))
        return 'chat.poll.create.answer-too-long';
    if (new Set(answers.map((answer) => answer.toLocaleLowerCase())).size !== answers.length) {
        return 'chat.poll.create.same-answers';
    }

    return null;
}

/** The answers a draft sends: trimmed, the empty ones left out. */
export function pollDraftAnswers(options: readonly string[]): string[] {
    return options.map((option) => option.trim()).filter((option) => option.length > 0);
}
