import { StyleSheet, View } from 'react-native';

import { useChatConnectionLost, useChatText } from '../provider/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

/** Says there is no connection; see the web `ConnectionBar`. */
export function ConnectionBar({ withHint = false }: Readonly<{ withHint?: boolean }>): React.JSX.Element {
    const t = useChatText();
    const { theme } = useChatNative();
    const isLost = useChatConnectionLost();
    const c = theme.color;

    return (
        <View accessibilityLiveRegion="polite">
            {isLost && (
                <View style={[styles.bar, { backgroundColor: c.sunken, borderBottomColor: c.line }]}>
                    <ChatText style={[styles.title, { color: c.ink }]}>{t('chat.connection.lost')}</ChatText>
                    {withHint && (
                        <ChatText style={[styles.hint, { color: c.muted }]}>{t('chat.connection.lost-hint')}</ChatText>
                    )}
                </View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    bar: { paddingHorizontal: 16, paddingVertical: 8, gap: 2, borderBottomWidth: 1 },
    title: { fontSize: 14, fontWeight: '600' },
    hint: { fontSize: 13, lineHeight: 18 },
});
