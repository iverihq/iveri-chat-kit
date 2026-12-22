import type { Maybe } from '@iveri/contracts';
import type { ChatStatusLine } from '@iveri/contracts/chat';
import type { StyleProp, TextStyle } from 'react-native';

import { useChatContext, useNow } from '../provider/index.js';
import { activeStatusLine, statusLineText } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

export interface NativeStatusLineTextProps {
    /** As `chat-api` sent it with a person; absent and null both draw nothing. */
    line: Maybe<ChatStatusLine>;
    style?: StyleProp<TextStyle>;
}

/** Somebody's status on one line. Draws nothing without `allowStatusLine`, without a status, and once it ends. */
export function StatusLineText({ line, style }: Readonly<NativeStatusLineTextProps>): React.JSX.Element | null {
    const { allowStatusLine } = useChatContext();
    const { theme } = useChatNative();
    const now = useNow();
    const active = allowStatusLine ? activeStatusLine(line, now) : null;
    if (active === null) return null;

    return (
        <ChatText numberOfLines={1} style={[{ fontSize: 13, color: theme.color.inkSoft }, style]}>
            {statusLineText(active)}
        </ChatText>
    );
}
