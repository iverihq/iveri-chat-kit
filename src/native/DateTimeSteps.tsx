import { Pressable, StyleSheet, View } from 'react-native';

import { useChatContext, useChatText } from '../provider/index.js';
import { calendarDateWords, calendarDay, instantOf, wallClockOf, type ChatWallClock } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

const MINUTE_STEP = 5;
const DAYS_IN_WEEK = 7;

export interface DateTimeStepsProps {
    at: Date;
    onChange: (at: Date) => void;
    /** Adds a step of a week, where the day may be months away. */
    withWeeks?: boolean;
}

/** One part of the time with a way to each side of it: the kit asks no app for a native date picker. */
function Stepper({
    name,
    value,
    onStep,
}: Readonly<{ name: string; value: string; onStep: (step: number) => void }>): React.JSX.Element {
    const t = useChatText();
    const { theme } = useChatNative();
    const c = theme.color;
    const button = (step: number, label: string, glyph: string): React.JSX.Element => (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={() => {
                onStep(step);
            }}
            style={({ pressed }) => [styles.step, { borderColor: c.line }, pressed && { backgroundColor: c.raised }]}
        >
            <ChatText style={{ fontSize: 20, color: c.accent }}>{glyph}</ChatText>
        </Pressable>
    );

    return (
        <View style={styles.stepper}>
            <ChatText style={[styles.caption, styles.stepName, { color: c.muted }]}>{name}</ChatText>
            {button(-1, t('chat.schedule.earlier', { name }), '−')}
            <ChatText accessibilityLiveRegion="polite" style={[styles.stepValue, { color: c.ink }]}>
                {value}
            </ChatText>
            {button(1, t('chat.schedule.later', { name }), '＋')}
        </View>
    );
}

/** A day and a time chosen in steps, by the reader's own clock. */
export function DateTimeSteps({ at, onChange, withWeeks = false }: Readonly<DateTimeStepsProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, timeZone } = useChatContext();
    const clock = wallClockOf(at, timeZone);
    const move = (change: Partial<ChatWallClock>): void => {
        onChange(instantOf({ ...clock, ...change }, timeZone));
    };
    const pad = (value: number): string => String(value).padStart(2, '0');
    const date = calendarDateWords(calendarDay(at, timeZone), translate);

    return (
        <>
            {withWeeks && (
                <Stepper
                    name={t('chat.event.field.week')}
                    value={date}
                    onStep={(step) => {
                        move({ day: clock.day + step * DAYS_IN_WEEK });
                    }}
                />
            )}
            <Stepper
                name={t('chat.schedule.day')}
                value={date}
                onStep={(step) => {
                    move({ day: clock.day + step });
                }}
            />
            <Stepper
                name={t('chat.schedule.hour')}
                value={pad(clock.hour)}
                onStep={(step) => {
                    move({ hour: clock.hour + step });
                }}
            />
            <Stepper
                name={t('chat.schedule.minute')}
                value={pad(clock.minute)}
                onStep={(step) => {
                    const { minute } = clock;
                    move({
                        minute:
                            (step > 0 ? Math.floor(minute / MINUTE_STEP) : Math.ceil(minute / MINUTE_STEP)) *
                                MINUTE_STEP +
                            step * MINUTE_STEP,
                    });
                }}
            />
        </>
    );
}

const styles = StyleSheet.create({
    caption: { fontSize: 13 },
    stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    stepName: { width: 64 },
    stepValue: { flex: 1, textAlign: 'center', fontSize: 16 },
    step: { width: 44, height: 44, borderWidth: 1, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
