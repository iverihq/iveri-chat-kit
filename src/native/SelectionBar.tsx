import { CHAT_SELECTED_MESSAGES } from '@iveri/contracts/chat';
import type { ChatConversation, ChatMessage } from '@iveri/contracts/chat';
import { useEffect, useState } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, View } from 'react-native';

import { useChatText, useNow } from '../provider/index.js';
import { selectionPermissions, selectionText } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

/** Long enough to read "Copied" before the bar goes. */
const COPIED_MS = 1_200;

export interface SelectionBarProps {
    conversation: ChatConversation;
    /** What is chosen and still there, in the order it was said. */
    selected: readonly ChatMessage[];
    onForward: () => void;
    onDelete: () => void;
    onClose: () => void;
}

/**
 * What can be done with everything chosen, in the composer's place. The actions stand under the count and take a second
 * row where their words need one, as the Georgian ones do on a phone: a label is never cut.
 */
export function SelectionBar({
    conversation,
    selected,
    onForward,
    onDelete,
    onClose,
}: Readonly<SelectionBarProps>): React.JSX.Element {
    const t = useChatText();
    const now = useNow();
    const { theme, capabilities } = useChatNative();
    const c = theme.color;
    const [copied, setCopied] = useState(false);
    const permissions = selectionPermissions(selected, conversation, now);

    useEffect(() => {
        if (!copied) return undefined;
        const timer = setTimeout(onClose, COPIED_MS);

        return (): void => {
            clearTimeout(timer);
        };
    }, [copied, onClose]);

    // Android's back lets the messages go before it leaves the conversation.
    useEffect(() => {
        if (Platform.OS !== 'android') return undefined;
        const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
            onClose();

            return true;
        });

        return (): void => {
            subscription.remove();
        };
    }, [onClose]);

    const action = (
        label: string,
        isAllowed: boolean,
        onPress: () => void,
        tone: 'default' | 'danger' = 'default',
    ): React.JSX.Element => (
        <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !isAllowed }}
            disabled={!isAllowed}
            onPress={onPress}
            style={({ pressed }) => [
                styles.action,
                { borderColor: c.line },
                pressed && { backgroundColor: c.raised },
                !isAllowed && { opacity: 0.4 },
            ]}
        >
            <ChatText style={{ fontSize: 14, fontWeight: '600', color: tone === 'danger' ? c.critical : c.ink }}>
                {label}
            </ChatText>
        </Pressable>
    );

    return (
        <View
            accessibilityLabel={t('chat.selection.label')}
            style={[styles.bar, { backgroundColor: c.surface, borderTopColor: c.line }]}
        >
            <View style={styles.line}>
                <View accessibilityLiveRegion="polite" style={styles.count}>
                    <ChatText style={{ fontSize: 15, fontWeight: '600', color: c.ink }}>
                        {copied ? t('chat.action.copied') : t('chat.selection.count', { count: selected.length })}
                    </ChatText>
                    {!copied && selected.length >= CHAT_SELECTED_MESSAGES && (
                        <ChatText style={{ fontSize: 13, color: c.muted }}>
                            {t('chat.selection.full', { max: CHAT_SELECTED_MESSAGES })}
                        </ChatText>
                    )}
                </View>
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('chat.selection.cancel')}
                    onPress={onClose}
                    hitSlop={10}
                >
                    <ChatText style={{ fontSize: 15, fontWeight: '600', color: c.accent }}>
                        {t('chat.common.cancel')}
                    </ChatText>
                </Pressable>
            </View>
            <View style={[styles.line, styles.actions]}>
                {capabilities.copyText !== undefined &&
                    action(t('chat.action.copy'), permissions.canCopy, () => {
                        capabilities.copyText?.(selectionText(selected));
                        setCopied(true);
                    })}
                {action(t('chat.action.forward'), permissions.canForward, onForward)}
                {action(t('chat.delete-message.confirm'), permissions.canDeleteForMe, onDelete, 'danger')}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    bar: { gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
    line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    count: { flex: 1, minWidth: 0 },
    actions: { flexWrap: 'wrap' },
    action: {
        flexGrow: 1,
        minHeight: 44,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderRadius: 10,
        paddingHorizontal: 8,
    },
});
