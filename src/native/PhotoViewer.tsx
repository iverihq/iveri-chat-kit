import type { Nullable } from '@iveri/contracts';
import type { ChatAttachment } from '@iveri/contracts/chat';
import { useRef, useState } from 'react';
import {
    ActivityIndicator,
    FlatList,
    Image,
    Modal,
    Platform,
    Pressable,
    StatusBar,
    StyleSheet,
    useWindowDimensions,
    View,
} from 'react-native';

import { useChatText } from '../provider/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

export interface PhotoViewerProps {
    /** Every photograph of the message, in its order. */
    photos: readonly ChatAttachment[];
    startIndex: number;
    senderName: string;
    /** When it was sent, in words. */
    when: string;
    /** The message's own words, under its photographs. */
    caption: Nullable<string>;
    onClose: () => void;
}

const WHITE = '#FFFFFF';
const SOFT = 'rgba(255, 255, 255, 0.72)';

/** Below the clock and the camera of a phone; the kit asks no app for its safe area. */
const TOP = Platform.select({ ios: 56, android: (StatusBar.currentHeight ?? 24) + 8, default: 12 });

function Photo({
    photo,
    width,
    height,
    label,
}: Readonly<{ photo: ChatAttachment; width: number; height: number; label: string }>): React.JSX.Element {
    const [isLoaded, setIsLoaded] = useState(false);

    return (
        <View style={{ width, height }}>
            {!isLoaded && <ActivityIndicator color={WHITE} style={StyleSheet.absoluteFill} />}
            <Image
                source={{ uri: photo.url }}
                resizeMode="contain"
                accessibilityLabel={label}
                onLoadEnd={() => {
                    setIsLoaded(true);
                }}
                style={styles.photo}
            />
        </View>
    );
}

/**
 * A message's photographs over the whole screen of a phone: swiped through, with who sent them and when above, and
 * what they wrote below. The arrows do what a swipe does, for a screen reader and for the web build.
 */
export function PhotoViewer({
    photos,
    startIndex,
    senderName,
    when,
    caption,
    onClose,
}: Readonly<PhotoViewerProps>): React.JSX.Element {
    const t = useChatText();
    const { capabilities } = useChatNative();
    const { width } = useWindowDimensions();
    const [index, setIndex] = useState(startIndex);
    // A page of a list has no height of its own to fill, so each is given the room that is left.
    const [height, setHeight] = useState(0);
    const list = useRef<FlatList<ChatAttachment>>(null);
    const photo = photos[Math.min(index, photos.length - 1)];
    const hasMany = photos.length > 1;
    // One still on its way is on this phone only, with no address to open elsewhere.
    const canOpen = capabilities.openUrl !== undefined && /^https?:/u.test(photo.url);

    const moveTo = (next: number): void => {
        setIndex(next);
        list.current?.scrollToIndex({ index: next, animated: false });
    };
    const arrow = (label: string, glyph: string, next: number): React.JSX.Element => {
        const isEnd = next < 0 || next >= photos.length;

        return (
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ disabled: isEnd }}
                disabled={isEnd}
                onPress={() => {
                    moveTo(next);
                }}
                style={[styles.button, isEnd && styles.isOff]}
            >
                <ChatText style={styles.arrow}>{glyph}</ChatText>
            </Pressable>
        );
    };

    return (
        <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
            <View style={styles.screen}>
                <View style={[styles.bar, { paddingTop: TOP }]}>
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('chat.common.close')}
                        onPress={onClose}
                        style={styles.button}
                    >
                        <ChatText style={styles.close}>✕</ChatText>
                    </Pressable>
                    <View style={styles.who}>
                        <ChatText numberOfLines={1} style={styles.name}>
                            {senderName}
                        </ChatText>
                        <ChatText numberOfLines={1} style={styles.when}>
                            {when}
                        </ChatText>
                    </View>
                    {canOpen && (
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={t('chat.message.download', { name: photo.fileName })}
                            onPress={() => {
                                capabilities.openUrl?.(photo.url);
                            }}
                            style={styles.button}
                        >
                            <ChatText style={styles.arrow}>↓</ChatText>
                        </Pressable>
                    )}
                </View>
                <View
                    onLayout={(event) => {
                        setHeight(event.nativeEvent.layout.height);
                    }}
                    style={styles.pages}
                >
                    <FlatList
                        ref={list}
                        data={photos}
                        horizontal
                        pagingEnabled
                        showsHorizontalScrollIndicator={false}
                        initialScrollIndex={startIndex}
                        getItemLayout={(_data, at) => ({ length: width, offset: width * at, index: at })}
                        keyExtractor={(entry) => entry.id}
                        renderItem={({ item }) => (
                            <Photo
                                photo={item}
                                width={width}
                                height={height}
                                label={t('chat.message.photo', { name: senderName })}
                            />
                        )}
                        onScroll={(event) => {
                            const at = Math.round(event.nativeEvent.contentOffset.x / width);
                            if (at !== index && at >= 0 && at < photos.length) setIndex(at);
                        }}
                        scrollEventThrottle={32}
                        extraData={height}
                    />
                </View>
                {caption !== null && (
                    <ChatText numberOfLines={4} style={styles.caption}>
                        {caption}
                    </ChatText>
                )}
                {hasMany && (
                    <View style={styles.steps}>
                        {arrow(t('chat.lightbox.previous'), '‹', index - 1)}
                        <ChatText accessibilityLiveRegion="polite" style={styles.when}>
                            {t('chat.lightbox.label', { index: index + 1, count: photos.length })}
                        </ChatText>
                        {arrow(t('chat.lightbox.next'), '›', index + 1)}
                    </View>
                )}
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    screen: { flex: 1, backgroundColor: '#0B0D12', paddingBottom: 24 },
    bar: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingBottom: 8 },
    who: { flex: 1, minWidth: 0 },
    name: { color: WHITE, fontSize: 16, fontWeight: '600' },
    when: { color: SOFT, fontSize: 13 },
    button: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
    isOff: { opacity: 0.3 },
    close: { color: WHITE, fontSize: 18 },
    arrow: { color: WHITE, fontSize: 24, lineHeight: 30 },
    pages: { flex: 1, minHeight: 0 },
    photo: { width: '100%', height: '100%' },
    caption: { color: WHITE, fontSize: 15, lineHeight: 21, paddingHorizontal: 20, paddingTop: 12 },
    steps: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        paddingTop: 8,
    },
});
