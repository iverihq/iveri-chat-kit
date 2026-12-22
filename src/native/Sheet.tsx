import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

export interface SheetActionProps {
    label: string;
    onPress: () => void;
    tone?: 'default' | 'primary' | 'danger';
    disabled?: boolean;
}

/** A button at the foot of a sheet. */
export function SheetAction({
    label,
    onPress,
    tone = 'default',
    disabled = false,
}: Readonly<SheetActionProps>): React.JSX.Element {
    const { theme } = useChatNative();
    const c = theme.color;
    const background = tone === 'primary' ? c.accent : tone === 'danger' ? c.critical : undefined;

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={onPress}
            style={[styles.button, { backgroundColor: background, opacity: disabled ? 0.5 : 1 }]}
        >
            <ChatText
                style={{
                    color: tone === 'primary' ? c.accentInk : tone === 'danger' ? '#ffffff' : c.ink,
                    fontSize: 16,
                    fontWeight: tone === 'default' ? '400' : '600',
                }}
            >
                {label}
            </ChatText>
        </Pressable>
    );
}

/**
 * What comes up from the bottom of a phone: a title, what it asks, what went wrong and its buttons. `isLong` is for a
 * form taller than the screen, which scrolls between the title and the buttons.
 */
export function Sheet({
    title,
    children,
    problem,
    actions,
    isLong = false,
}: Readonly<{
    title: string;
    children?: ReactNode;
    problem: string | null;
    actions: ReactNode;
    isLong?: boolean;
}>): React.JSX.Element {
    const { theme } = useChatNative();
    const c = theme.color;

    return (
        <View
            style={[
                styles.sheet,
                isLong && styles.long,
                {
                    backgroundColor: c.surface,
                    borderTopLeftRadius: theme.radius.panel,
                    borderTopRightRadius: theme.radius.panel,
                },
            ]}
        >
            <ChatText accessibilityRole="header" style={[styles.title, { color: c.ink }]}>
                {title}
            </ChatText>
            {isLong ? (
                <ScrollView
                    style={styles.scroll}
                    contentContainerStyle={styles.form}
                    keyboardShouldPersistTaps="handled"
                >
                    {children}
                </ScrollView>
            ) : (
                children
            )}
            {problem !== null && (
                <ChatText accessibilityRole="alert" style={[styles.caption, { color: c.critical }]}>
                    {problem}
                </ChatText>
            )}
            <View style={styles.actions}>{actions}</View>
        </View>
    );
}

const styles = StyleSheet.create({
    sheet: { gap: 10, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 28 },
    long: { maxHeight: '88%' },
    scroll: { flexShrink: 1 },
    form: { gap: 10 },
    title: { fontSize: 18, fontWeight: '600' },
    caption: { fontSize: 13, lineHeight: 18 },
    actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
    button: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
});
