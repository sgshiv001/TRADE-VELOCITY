"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, LogOut, UserRound } from "lucide-react";
import { useResource, type Profile } from "../../../frontend/src/AdvancedPanels";
import { inr } from "../../../frontend/src/api";
import { DataState } from "./Terminal";

export default function TraderProfile({username, profile, cash, save, openFunds, openSettings, signOut}: {
  username: string; profile: Profile; cash?: string; save(draft: Profile): Promise<Profile>;
  openFunds(): void; openSettings(): void; signOut(): Promise<void>;
}) {
  const contact = useResource<{verified_email: string | null}>("/account/contact");
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const name = draft ?? profile.name;
  const displayName = profile.name || username;

  async function saveName(event: FormEvent) {
    event.preventDefault();
    const proposed = name.trim();
    if (!proposed || proposed === profile.name || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await save({...profile, name: proposed});
      setDraft(null);
      setNotice("Display name saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your display name.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <div className="tv2-heading"><div><h1>Profile</h1><p>Your TradeVelocity account details.</p></div></div>
    <div className="tv2-profile-grid">
      <section className="tv2-surface tv2-profile-details" aria-label="Personal account details">
        <div className="tv2-profile-identity">
          <span className="tv2-profile-icon" aria-hidden="true"><UserRound size={26} /></span>
          <div><h2>{displayName}</h2><p>@{username}</p></div>
        </div>
        <dl>
          <div><dt>Username</dt><dd>{username}</dd></div>
          <div><dt>Email</dt><dd>{contact.data
            ? contact.data.verified_email
              ? <><span>{contact.data.verified_email}</span><span className="tv2-badge tv2-up">Verified</span></>
              : <span>Username sign-in · no verified email</span>
            : <DataState error={contact.error} retry={contact.reload} loading="Loading email…" />}</dd></div>
          <div><dt>Account type</dt><dd>Paper trading · INR</dd></div>
        </dl>
        <form className="tv2-profile-form" onSubmit={event => void saveName(event)}>
          <label htmlFor="trader-display-name">Display name</label>
          <div>
            <input id="trader-display-name" required maxLength={80} autoComplete="name"
              value={name} disabled={busy} placeholder="Enter your name" onChange={event => {
                setDraft(event.target.value); setError(""); setNotice("");
              }} />
            <button className="tv2-button" disabled={busy || !name.trim() || name.trim() === profile.name}>
              {busy ? "Saving…" : "Save name"}
            </button>
          </div>
        </form>
        {notice && <p className="tv2-info" role="status">{notice}</p>}
        {error && <p className="tv2-info" role="alert">{error}</p>}
      </section>
      <section className="tv2-surface tv2-profile-summary" aria-labelledby="account-summary-title">
        <h2 id="account-summary-title">Account summary</h2>
        <div><span>Available virtual cash</span><strong>{cash === undefined ? "—" : inr(cash)}</strong></div>
        <button type="button" className="tv2-button tv2-outline" onClick={openFunds}>Manage funds <ArrowRight aria-hidden="true" size={17} /></button>
        <button type="button" className="tv2-button tv2-outline" onClick={openSettings}>Appearance settings</button>
        <button type="button" className="tv2-button tv2-outline" onClick={() => void signOut()}><LogOut aria-hidden="true" size={16} /> Sign out</button>
      </section>
    </div>
  </>;
}
