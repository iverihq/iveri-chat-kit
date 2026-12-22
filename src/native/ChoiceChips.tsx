import { Pressable, StyleSheet, View } from 'react-native';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

export interface ChoiceChipsProps<Value> {
    /** What is being chosen, for a screen reader. */
    label: string;
    options: readonly { key: string; value: Value; label: string }[];
    value: Value;
    onChange: (value: Value) => void;
}

/** One of a few answers, all of them in sight and wrapping: what a select is on the web. */
export function ChoiceChips<Value>({
    label,
    options,
    value,
    onChange,
}: Readonly<ChoiceChipsProps<Value>>): React.JSX.Element {
    const { theme } = useChatNative();
    const c = theme.color;

    return (
        <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.row}>
            {options.map((option) => {
                const isChosen = option.value === value;

                return (
                    <Pressable
                        key={option.key}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: isChosen }}
                        aria-checked={isChosen}
                        onPress={() => {
                            onChange(option.value);
                        }}
                        style={[
                            styles.chip,
                            {
                                borderColor: isChosen ? c.accent : c.line,
                                backgroundColor: isChosen ? c.accentSoft : c.surface,
                            },
                        ]}
                    >
                        <ChatText style={{ fontSize: 15, color: c.ink, fontWeight: isChosen ? '600' : '400' }}>
                            {option.label}
                        </ChatText>
                    </Pressable>
                );
            })}
        </View>
    );
}

const styles = StyleSheet.create({
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, minHeight: 40, justifyContent: 'center' },
});
