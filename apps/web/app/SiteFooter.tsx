import Image from "next/image";
import { Brand } from "./Brand";
import crest from "./hash-syndicate-crest.png";

export function SiteFooter() {
  return <footer className="tv2-site-width tv2-site-footer">
    <Brand />
    <a href="/download">Downloads</a>
    <a href="/policies">Policies</a>
    <span className="tv2-site-credit">
      <Image src={crest} alt="" width={60} height={60} unoptimized />
      <strong>Made by Hash Syndicate</strong>
    </span>
    <span>Simulated trading · Educational use</span>
  </footer>;
}
