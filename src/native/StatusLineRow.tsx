import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useChatProfile } from '../query/index.js';
import { activeStatusLine, statusLineText, statusLineUntil } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';
import { StatusLineSheet } from './StatusLineSheet.js';

/**
 * My own status on a phone, for wherever the app shows me to myself: what it says and until when, or an invitation to
 * set one. Draws nothing without `allowStatusLine` or outside Baasi's own network.
 */
export function StatusLineRow(): React.JSX.Element | null {
    const t = useChatText();
    const { translate, locale, timeZone, allowStatusLine } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const now = useNow();
    const profile = useChatProfile();
    const [isOpen, setIsOpen] = useState(false);
    if (!allowStatusLine || profile.data?.isNetwork !== true) return null;

    const line = activeStatusLine(profile.data.statusLine, now);
    const until = line === null ? null : statusLineUntil(line, translate, { locale, timeZone, now });

    return (
        <>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                    line === null
                        ? t('chat.status-line.set')
                        : t('chat.status-line.change', { text: statusLineText(line) })
                }
                onPress={() => {
                    setIsOpen(true);
                }}
                style={({ pressed }) => [
                    styles.row,
                    { borderColor: c.line, backgroundColor: pressed ? c.raised : c.surface },
                ]}
            >
                <View style={styles.words}>
                    <ChatText style={{ fontSize: 16, color: line === null ? c.muted : c.ink }}>
                        {line === null ? t('chat.status-line.set') : statusLineText(line)}
                    </ChatText>
                    {until !== null && <ChatText style={{ fontSize: 13, color: c.muted }}>{until}</ChatText>}
                </View>
                <ChatText style={{ fontSize: 16, color: c.muted }}>✎</ChatText>
            </Pressable>
            {isOpen && (
                <StatusLineSheet
                    current={line}
                    onClose={() => {
                        setIsOpen(false);
                    }}
                />
            )}
        </>
    );
}

const styles = StyleSheet.create({
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        minHeight: 48,
        borderWidth: 1,
        borderRadius: 10,
        paddingHorizontal: 14,
        paddingVertical: 10,
    },
    words: { flex: 1, minWidth: 0, gap: 2 },
});
