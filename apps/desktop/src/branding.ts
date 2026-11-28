import { app } from "electron";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const assets = app.isPackaged
  ? join(app.getAppPath(), "assets")
  : join(app.getAppPath(), "..", "..", "frontend", "public");

export const desktopIcon = join(assets, "icon-192.png");
const wordmark = readFileSync(join(assets, "tradevelocity-logo.png")).toString("base64");
export const desktopWordmark = `<img class="wordmark" src="data:image/png;base64,${wordmark}" alt="TradeVelocity" width="1200" height="181">`;

export const desktopStatusStyles = `
  :root{color-scheme:dark;--bg:#101012;--surface:#19191d;--text:#f6f6f7;--muted:#b3b3bd;--line:#37373f;--accent:#e4e4e9;
    background:var(--bg);color:var(--text);font:16px/1.55 system-ui}
  body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;box-sizing:border-box;
    background:radial-gradient(ellipse at 50% 45%,var(--surface),var(--bg) 60%)}
  main{max-width:440px;padding:28px;border:1px solid var(--line);border-radius:16px;background:var(--surface);animation:enter .3s ease-out}
  .wordmark{display:block;width:min(100%,235px);height:auto;margin-bottom:26px}
  h1{margin:0;font-size:clamp(25px,4.7vw,36px);line-height:1.15}
  p{margin:14px 0;color:var(--muted)}
  a{display:inline-block;margin:7px 16px 0 0;color:var(--accent);text-underline-offset:4px}
  a:focus-visible{outline:2px solid currentColor;outline-offset:4px}
  .progress{display:block;position:relative;width:160px;height:3px;margin-top:22px;overflow:hidden;border-radius:999px;background:var(--line)}
  .progress::after{content:"";display:block;width:44%;height:100%;border-radius:inherit;background:var(--accent);animation:sweep 1.35s ease-in-out infinite}
  @keyframes enter{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
  @keyframes sweep{from{transform:translateX(-100%)}to{transform:translateX(330%)}}
  @media(prefers-color-scheme:light){:root{color-scheme:light;--bg:#f4f4f6;--surface:#fff;--text:#202024;--muted:#52525f;--line:#d5d5dd;--accent:#353541}.wordmark{filter:invert(1)}}
  @media(prefers-reduced-motion:reduce){main,.progress::after{animation:none}}
`;
