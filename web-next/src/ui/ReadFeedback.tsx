import { Button } from './primitives';

export function ReadFeedback({
	loadingText,
	errorText,
	retryLabel,
	onRetry,
}: {
	loadingText?: string | undefined;
	errorText?: string;
	retryLabel: string;
	onRetry: () => void;
}) {
	return (
		<>
			{loadingText && <p role="status">{loadingText}</p>}
			{errorText && (
				<>
					<p role="alert">{errorText}</p>
					<Button onClick={onRetry}>{retryLabel}</Button>
				</>
			)}
		</>
	);
}
