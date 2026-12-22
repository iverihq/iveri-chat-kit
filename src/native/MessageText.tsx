import type { ChatMention } from '@iveri/contracts/chat';
import type { StyleProp, TextStyle } from 'react-native';

import { useChatContext } from '../provider/index.js';
import { messageParts } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

export interface MessageTextProps {
    text: string;
    mentions?: readonly ChatMention[];
    style?: StyleProp<TextStyle>;
}

/** Something a person wrote, with web addresses and mentioned names drawn as what they are. */
export function MessageText({ text, mentions = [], style }: Readonly<MessageTextProps>): React.JSX.Element {
    const { currentUserId } = useChatContext();
    const { theme, capabilities } = useChatNative();
    const c = theme.color;

    return (
        <ChatText style={style}>
            {messageParts(text, mentions).map((part, index) =>
                part.type === 'mention' ? (
                    <ChatText
                        key={`mention-${index}`}
                        style={{
                            color: c.accent,
                            fontWeight: '600',
                            backgroundColor: part.userId === currentUserId ? c.accentSoft : undefined,
                        }}
                    >
                        {part.text}
                    </ChatText>
                ) : part.type === 'link' ? (
                    <ChatText
                        key={`link-${index}`}
                        accessibilityRole="link"
                        onPress={() => capabilities.openUrl?.(part.href)}
                        style={{ color: c.link, textDecorationLine: 'underline' }}
                    >
                        {part.text}
                    </ChatText>
                ) : (
                    part.text
                ),
            )}
        </ChatText>
    );
}
