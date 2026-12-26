import { useEffect } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native';

import { useArrivingMessages, type ArrivingMessagesOptions } from '../query/index.js';

import { ChatText } from './ChatText.js';

/** Says each message of somebody else once, as it arrives. iOS has no live regions and is told outright. */
export function ArrivingMessages(options: Readonly<ArrivingMessagesOptions>): React.JSX.Element | null {
    const lines = useArrivingMessages(options);

    useEffect(() => {
        if (Platform.OS !== 'ios' || lines.length === 0) return;
        AccessibilityInfo.announceForAccessibility(lines.map((line) => line.text).join('. '));
    }, [lines]);

    if (Platform.OS === 'ios') return null;

    return (
        <View accessibilityLiveRegion="polite" pointerEvents="none" style={styles.unseen} testID="arriving-messages">
            {lines.map((line) => (
                <ChatText key={line.id}>{line.text}</ChatText>
            ))}
        </View>
    );
}

const styles = StyleSheet.create({
    /** A point wide and almost clear: Android leaves out what is hidden or has no size. */
    unseen: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0.01 },
});
