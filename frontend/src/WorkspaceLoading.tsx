export default function WorkspaceLoading({theme, error, retry}: {
  theme?: "dark" | "light";
  error?: string;
  retry?: () => void;
}) {
  return <main className="tv2 tv2-boot" data-tv-theme={theme}>
    <div className="tv2-boot-card">
      <img src="/tradevelocity-logo.png" alt="TradeVelocity" width={1200} height={181} />
      {error ? <>
        <p role="alert">{error}</p>
        <button className="tv2-button" onClick={retry}>Retry connection</button>
      </> : <div role="status">
        <span className="tv2-boot-progress" aria-hidden="true" />
        <p>Connecting to TradeVelocity…</p>
      </div>}
    </div>
  </main>;
}
