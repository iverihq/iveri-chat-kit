import type { Nullable } from '@iveri/contracts';
import { CHAT_INVITE_LINKS_PER_GROUP, ChatInviteLinkRefusal } from '@iveri/contracts/chat';
import type { ChatInviteLink } from '@iveri/contracts/chat';

import { isChatApiError } from '../client/index.js';
import type { ChatKitMessageKey, ChatTranslate } from '../i18n/index.js';

import { formatNumber } from './format-number.js';
import { describeError } from './refusal.js';
import { formatScheduledTime } from './schedule.js';
import { formatDateWithYear, type TimeLabelOptions } from './time-label.js';

const DAY_HOURS = 24;

/** `ended` once its time has passed, `full` once every place is taken or held by somebody waiting. */
export type ChatInviteLinkState = 'open' | 'ended' | 'full';

export interface ChatInviteLinkOption {
    key: string;
    value: Nullable<number>;
    /** Null where the number itself says it. */
    labelKey: Nullable<ChatKitMessageKey>;
}

/** How long a new link works, in hours. The first has no end. */
export const INVITE_LINK_ENDS: readonly ChatInviteLinkOption[] = [
    { key: 'none', value: null, labelKey: 'chat.invite-link.end.none' },
    { key: 'day', value: DAY_HOURS, labelKey: 'chat.invite-link.end.day' },
    { key: 'week', value: 7 * DAY_HOURS, labelKey: 'chat.invite-link.end.week' },
    { key: 'month', value: 30 * DAY_HOURS, labelKey: 'chat.invite-link.end.month' },
];

/** How many people a new link lets in. The first has no limit. */
export const INVITE_LINK_PLACES: readonly ChatInviteLinkOption[] = [
    { key: 'none', value: null, labelKey: 'chat.invite-link.places.none' },
    ...[1, 5, 10, 25, 50, 100].map((value) => ({ key: String(value), value, labelKey: null })),
];

/** By this device's clock too, so a link that ends while the page is open says so without being asked for again. */
export function inviteLinkState(link: ChatInviteLink, now: Date): ChatInviteLinkState {
    if (link.expiresAt !== null && new Date(link.expiresAt).getTime() <= now.getTime()) return 'ended';

    return link.isUsable ? 'open' : 'full';
}

/** What is worth saying under a link: how many came in and wait, when it ends and how many places are left. */
export function inviteLinkLines(link: ChatInviteLink, t: ChatTranslate, options: TimeLabelOptions): string[] {
    const lines = [
        t('chat.invite-link.joined', {
            count: formatNumber(link.joinedCount, options.locale),
            date: formatDateWithYear(new Date(link.createdAt), t, options),
        }),
    ];

    if (link.waitingCount > 0) {
        lines.push(t('chat.invite-link.waiting', { count: formatNumber(link.waitingCount, options.locale) }));
    }
    if (link.maxUses !== null) {
        const left = Math.max(0, link.maxUses - link.joinedCount - link.waitingCount);
        lines.push(
            t('chat.invite-link.left', {
                left: formatNumber(left, options.locale),
                max: formatNumber(link.maxUses, options.locale),
            }),
        );
    }
    if (link.expiresAt !== null) {
        lines.push(t('chat.invite-link.ends', { time: formatScheduledTime(link.expiresAt, t, options) }));
    }

    return lines;
}

/** What to say when a link could not be made or closed: the group's limit, or anything else a group refuses. */
export function describeInviteLinkError(error: unknown, t: ChatTranslate): string {
    return isChatApiError(error) && error.details?.reason === ChatInviteLinkRefusal.LIMIT
        ? t('chat.invite-link.limit', { max: CHAT_INVITE_LINKS_PER_GROUP })
        : describeError(error, t);
}
