import { StyleSheet, View } from 'react-native';

import { useChatNative } from './native-context.js';

/**
 * The ring at the end of a row somebody can choose, filled once it is chosen. A picture only: the row itself says
 * whether it is checked, so a screen reader must not read this as part of the row's name.
 */
export function ChoiceMark({ isChosen }: Readonly<{ isChosen: boolean }>): React.JSX.Element {
    const { theme } = useChatNative();
    const c = theme.color;

    return (
        <View
            aria-hidden
            importantForAccessibility="no-hide-descendants"
            style={[styles.ring, { borderColor: isChosen ? c.accent : c.faint }]}
        >
            {isChosen && <View style={[styles.dot, { backgroundColor: c.accent }]} />}
        </View>
    );
}

const styles = StyleSheet.create({
    ring: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
    dot: { width: 12, height: 12, borderRadius: 6 },
});
