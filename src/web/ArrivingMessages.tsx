import { useArrivingMessages, type ArrivingMessagesOptions } from '../query/index.js';

/** Says each message of somebody else once, as it arrives. */
export function ArrivingMessages(options: Readonly<ArrivingMessagesOptions>): React.JSX.Element {
    const lines = useArrivingMessages(options);

    return (
        <div aria-live="polite" className="sr-only" data-arriving-messages="">
            {lines.map((line) => (
                <p key={line.id}>{line.text}</p>
            ))}
        </div>
    );
}
