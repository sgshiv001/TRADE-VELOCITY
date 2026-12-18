import { Brand } from "./Brand";
import { androidDownload, androidReleaseNotes, androidVersion, releaseChecksums, releaseNotes, releaseVersion, windowsDownload } from "./releases";
import { SiteFooter } from "./SiteFooter";

export default function DownloadPage() {
  return <div className="tv2 tv2-site">
    <header className="tv2-site-header"><div className="tv2-site-width tv2-site-nav"><Brand /><a href="/app">Open live app</a></div></header>
    <main className="tv2-site-width tv2-download">
      <h1>Download TradeVelocity</h1>
      <p>Sign in to the same paper-trading account on Windows, Android, or in your browser.</p>
      <div className="tv2-release-grid">
        <article className="tv2-surface"><h2>Windows x64</h2>
          <p>Double-click the standalone EXE and approve sign-in in your browser to open your live account.</p>
          <a className="tv2-button" href={windowsDownload}>Download Windows EXE</a>
          <p>Version {releaseVersion} · Windows x64 · Unsigned</p>
          <a href={releaseChecksums}>SHA-256 checksum</a> · <a href={releaseNotes}>Release notes</a>
        </article>
        <article className="tv2-surface"><h2>Android</h2>
          <p>Use the live trading workspace with native tabs for Markets, Trade, Orders, Portfolio, and Profile. An internet connection is required.</p>
          <a className="tv2-button" href={androidDownload}>Download Android APK</a>
          <p>Version {androidVersion} · Android 7.0 or later</p>
          <a href={androidReleaseNotes}>Release notes and checksum</a>
        </article>
        <article className="tv2-surface"><h2>Web app</h2>
          <p>Sign in to trade with virtual funds from your browser.</p>
          <a className="tv2-button" href="/app">Open live app</a>
        </article>
      </div>
    </main>
    <SiteFooter />
  </div>;
}
