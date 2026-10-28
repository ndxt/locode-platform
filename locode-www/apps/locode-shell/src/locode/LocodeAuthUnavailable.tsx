import { shellText } from './i18n';

export function LocodeAuthUnavailable({
  error,
  onRetry,
}: {
  error?: string | undefined;
  onRetry: () => void;
}) {
  return (
    <div role="alert">
      <p>{shellText('messages.sessionVerificationUnavailable')}</p>
      {error && <p>{error}</p>}
      <button onClick={onRetry}>{shellText('messages.retrySessionVerification')}</button>
    </div>
  );
}
