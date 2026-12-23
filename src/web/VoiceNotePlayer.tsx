import type { Nullable } from '@iveri/contracts';
import type { ChatAttachment, ChatMessage } from '@iveri/contracts/chat';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useChatContext, useChatText } from '../provider/index.js';
import { useVoicePlayback } from '../query/index.js';
import { downsampleWaveform, formatDuration, formatVoiceSpeed } from '../util/index.js';

import { PauseIcon, PlayIcon } from './icons.js';
import { cn, FOCUS_RING, ROW_TEXT_WIDTH } from './style.js';

const BARS = 36;

/** Only one voice note plays at a time on a page: starting one pauses whichever was playing. */
let playing: HTMLAudioElement | null = null;

export interface VoiceNotePlayerProps {
    attachment: ChatAttachment;
    isOwn: boolean;
    /** The message it came in, for telling its author it was heard and for what plays next. */
    message?: Nullable<ChatMessage>;
    /** Who has listened to mine, in words. */
    heard?: Nullable<string>;
}

/**
 * A voice note: play and pause, its shape, how far through it is, and a slider to move through it.
 *
 * The slider is a real `<input type="range">` laid over the waveform, so it is reachable by keyboard and
 * announced with the position in words; the bars beneath it are decoration. The audio loads only when
 * played (`preload="none"`), because a long conversation is full of notes nobody will play again.
 *
 * With `allowVoiceExtras` it also has a speed every voice note shares, a dot until I have listened, and starts by itself
 * when the one before it ends (`useVoicePlayback`).
 */
export function VoiceNotePlayer({
    attachment,
    isOwn,
    message = null,
    heard = null,
}: Readonly<VoiceNotePlayerProps>): React.JSX.Element {
    const t = useChatText();
    const { locale } = useChatContext();
    const playback = useVoicePlayback(message);
    const { speed, cycleSpeed, isRequested, onRefused } = playback;
    const audio = useRef<HTMLAudioElement>(null);
    const [isPlaying, setIsPlaying] = useState(false);
    const [position, setPosition] = useState(0);
    const durationMs = attachment.durationMs ?? 0;
    const bars = downsampleWaveform(attachment.waveform ?? [], BARS);
    const progress = durationMs > 0 ? Math.min(1, position / durationMs) : 0;

    useEffect(() => {
        const node = audio.current;

        return (): void => {
            if (node !== null && playing === node) playing = null;
            node?.pause();
        };
    }, []);

    // Loading a sound puts its rate back to the default one, so both are set.
    useEffect(() => {
        if (audio.current === null) return;
        audio.current.defaultPlaybackRate = speed;
        audio.current.playbackRate = speed;
    }, [speed]);

    const play = useCallback(async (): Promise<void> => {
        const node = audio.current;
        if (node === null) return;
        if (playing !== null && playing !== node) playing.pause();
        playing = node;
        try {
            await node.play();
        } catch {
            onRefused();
        }
    }, [onRefused]);

    useEffect(() => {
        if (isRequested) void play();
    }, [isRequested, play]);

    const toggle = (): void => {
        if (audio.current?.paused === false) audio.current.pause();
        else void play();
    };

    return (
        <div className="flex min-w-0 items-center gap-3 py-1 sm:min-w-64">
            <audio
                ref={audio}
                src={attachment.url}
                preload="none"
                onPlay={() => {
                    setIsPlaying(true);
                    playback.onStarted();
                }}
                onPause={() => {
                    setIsPlaying(false);
                }}
                onError={() => {
                    setIsPlaying(false);
                }}
                onEnded={() => {
                    setIsPlaying(false);
                    setPosition(0);
                    playback.onFinished();
                }}
                onTimeUpdate={(event) => {
                    setPosition(event.currentTarget.currentTime * 1000);
                }}
            />
            <button
                type="button"
                onClick={toggle}
                aria-label={t(isPlaying ? 'chat.voice.pause' : 'chat.voice.play')}
                className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors duration-fast',
                    isOwn
                        ? 'bg-chat-accent text-chat-accent-ink hover:bg-chat-accent-hover'
                        : 'bg-chat-accent-soft text-chat-accent hover:bg-chat-accent-line',
                    FOCUS_RING,
                )}
            >
                {isPlaying ? <PauseIcon className="h-4 w-4" /> : <PlayIcon className="h-4 w-4 translate-x-px" />}
            </button>
            <div className={cn('flex flex-1 flex-col gap-1 before:-mb-1', ROW_TEXT_WIDTH)}>
                <div className="relative h-7">
                    <div aria-hidden="true" className="flex h-full items-center gap-[2px]">
                        {bars.map((level, index) => (
                            <span
                                // A fixed sequence for one attachment, never reordered: the position is the identity.
                                key={`bar-${index}`}
                                style={{ height: `${Math.max(12, level)}%` }}
                                className={cn(
                                    'w-[3px] flex-1 rounded-full transition-colors duration-fast',
                                    index / BARS < progress ? 'bg-chat-accent' : 'bg-chat-line-strong',
                                )}
                            />
                        ))}
                    </div>
                    <input
                        type="range"
                        min={0}
                        max={Math.max(1, durationMs)}
                        step={100}
                        value={Math.min(position, Math.max(1, durationMs))}
                        aria-label={t('chat.voice.position')}
                        aria-valuetext={`${formatDuration(position)} / ${formatDuration(durationMs)}`}
                        onChange={(event) => {
                            const next = Number(event.target.value);
                            setPosition(next);
                            if (audio.current !== null) audio.current.currentTime = next / 1000;
                        }}
                        className={cn('absolute inset-0 h-full w-full cursor-pointer opacity-0', FOCUS_RING)}
                    />
                </div>
                <span className="flex flex-wrap items-center gap-x-1.5 text-2xs text-chat-muted">
                    <span className="tabular-nums">
                        {formatDuration(isPlaying || position > 0 ? position : durationMs)}
                    </span>
                    {playback.isUnheard && (
                        <span
                            role="img"
                            aria-label={t('chat.voice.unheard')}
                            title={t('chat.voice.unheard')}
                            className="h-2 w-2 shrink-0 rounded-full bg-chat-accent"
                        />
                    )}
                    {heard !== null && <span className="min-w-0 break-words">{heard}</span>}
                </span>
            </div>
            {cycleSpeed !== null && (
                <button
                    type="button"
                    onClick={cycleSpeed}
                    aria-label={t('chat.voice.speed', { speed: formatVoiceSpeed(speed, locale) })}
                    title={t('chat.voice.speed', { speed: formatVoiceSpeed(speed, locale) })}
                    className={cn(
                        'h-7 min-w-11 shrink-0 rounded-full border px-2 text-caption font-semibold tabular-nums transition-colors duration-fast',
                        speed === 1
                            ? 'border-chat-line-strong text-chat-ink-soft hover:bg-chat-raised'
                            : 'border-chat-accent bg-chat-accent text-chat-accent-ink hover:bg-chat-accent-hover',
                        FOCUS_RING,
                    )}
                >
                    {formatVoiceSpeed(speed, locale)}
                </button>
            )}
        </div>
    );
}
