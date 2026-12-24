import type { Nullable, UUID } from '@iveri/contracts';
import type { ChatConversationSummary, ChatMessageSearchHit } from '@iveri/contracts/chat';

import type { ChatTranslate } from '../i18n/index.js';

import { conversationHeading } from './product-text.js';

/** Where "search in this conversation" stands: the match on screen and its place, counted from the newest. */
export interface ConversationSearchPosition {
    hit: Nullable<ChatMessageSearchHit>;
    /** 1 for the newest match; 0 when there is none. */
    position: number;
    count: number;
}

/**
 * The match a reader is on. The one they moved to while it is still among the results, else the newest, so a
 * new query starts at the bottom of the thread, where the reader already is.
 */
export function conversationSearchPosition(
    hits: readonly ChatMessageSearchHit[],
    chosenMessageId: Nullable<UUID>,
): ConversationSearchPosition {
    const index = Math.max(
        0,
        hits.findIndex((hit) => hit.messageId === chosenMessageId),
    );
    const hit = hits.at(index) ?? null;

    return { hit, position: hit === null ? 0 : index + 1, count: hits.length };
}

/**
 * The match one step further back in the thread (`older`, up the screen) or forward (`newer`), or null at the
 * end of the results. It stops rather than wrapping: jumping from the oldest match back to the newest moves the
 * whole thread under the reader without saying so.
 */
export function stepConversationSearch(
    hits: readonly ChatMessageSearchHit[],
    chosenMessageId: Nullable<UUID>,
    direction: 'older' | 'newer',
): Nullable<UUID> {
    const { position } = conversationSearchPosition(hits, chosenMessageId);
    // `at` reads a negative index from the end, so the newest match has no newer one by this check, not by `at`.
    if (position === 0 || (direction === 'newer' && position === 1)) return null;
    const next = hits.at(direction === 'older' ? position : position - 2);

    return next?.messageId ?? null;
}

/** Whether what somebody typed is in how a conversation is named to them: its title, label, subtitle or handle. */
export function matchesConversation(
    conversation: ChatConversationSummary,
    query: string,
    translate: ChatTranslate,
    locale: string,
): boolean {
    const { title, label, subtitle } = conversationHeading(conversation, translate);
    const wanted = query.toLocaleLowerCase(locale);

    return [title, label ?? '', subtitle ?? '', conversation.other?.handle ?? ''].some((text) =>
        text.toLocaleLowerCase(locale).includes(wanted),
    );
}
