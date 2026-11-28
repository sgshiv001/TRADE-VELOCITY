export function Brand({href = "/"}: {href?: string}) {
  return <a className="tv2-brand" href={href} aria-label="TradeVelocity home">
    <img className="tv2-brand-wordmark" src="/tradevelocity-logo.png" alt="" width={1200} height={181} />
    <img className="tv2-brand-mark" src="/tradevelocity-mark.png" alt="" width={512} height={264} />
  </a>;
}
