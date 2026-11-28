import { Brand } from "./Brand";
import { androidDownload, androidReleaseNotes, androidVersion, releaseChecksums, releaseNotes, releaseVersion, windowsDownload } from "./releases";

export default function DownloadPage() {
  return <div className="tv2 tv2-site">
    <header className="tv2-site-header"><div className="tv2-site-width tv2-site-nav"><Brand /><a href="/app">Open workspace</a></div></header>
    <main className="tv2-site-width tv2-download">
      <h1>Download TradeVelocity</h1>
      <p>Sign in to the same paper-trading account on Windows, Android, or in your browser.</p>
      <div className="tv2-release-grid">
        <article className="tv2-surface"><h2>Windows x64</h2>
          <p>Double-click the standalone EXE. Approve sign-in in your browser to open your live account, or choose <strong>View → Offline demo</strong> for the bundled local workspace.</p>
          <a className="tv2-button" href={windowsDownload}>Download Windows EXE</a>
          <p>Version {releaseVersion} · Windows x64 · Unsigned</p>
          <a href={releaseChecksums}>SHA-256 checksum</a> · <a href={releaseNotes}>Release notes</a>
        </article>
        <article className="tv2-surface"><h2>Android</h2>
          <p>Open the live trading workspace inside the Android app. An internet connection is required.</p>
          <a className="tv2-button" href={androidDownload}>Download Android APK</a>
          <p>Version {androidVersion} · Android 7.0 or later</p>
          <a href={androidReleaseNotes}>Release notes and checksum</a>
        </article>
        <article className="tv2-surface"><h2>Web app</h2>
          <p>Sign in to trade with virtual funds, or open the presentation demo and walk through a partial fill.</p>
          <a className="tv2-button" href="/app?view=demo">Open presentation demo</a>
        </article>
      </div>
    </main>
  </div>;
}
