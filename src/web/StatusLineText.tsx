import type { Maybe } from '@iveri/contracts';
import type { ChatStatusLine } from '@iveri/contracts/chat';

import { useChatContext, useNow } from '../provider/index.js';
import { activeStatusLine, statusLineText } from '../util/index.js';

import { cn } from './style.js';

export interface StatusLineTextProps {
    /** As `chat-api` sent it with a person; absent and null both draw nothing. */
    line: Maybe<ChatStatusLine>;
    className?: string;
}

/**
 * Somebody's status on one line, whole in its `title`. Draws nothing without `allowStatusLine`, without a status, and
 * from the moment it ends.
 */
export function StatusLineText({ line, className }: Readonly<StatusLineTextProps>): React.JSX.Element | null {
    const { allowStatusLine } = useChatContext();
    const now = useNow();
    const active = allowStatusLine ? activeStatusLine(line, now) : null;
    if (active === null) return null;

    return (
        <span title={statusLineText(active)} className={cn('truncate', className ?? 'text-caption text-chat-ink-soft')}>
            {statusLineText(active)}
        </span>
    );
}
