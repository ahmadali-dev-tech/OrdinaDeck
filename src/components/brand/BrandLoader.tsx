import { useEffect, useState } from "react";

export function BrandLoader({ message = "Preparing your workspace…" }: { message?: string }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setStep((current) => (current + 1) % 4), 900);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div className="od-loader-screen" role="status" aria-live="polite">
      <div className="od-loader-grid" />
      <div className="od-loader-glow od-loader-glow-one" />
      <div className="od-loader-glow od-loader-glow-two" />
      <div className="od-loader-orbit od-loader-orbit-one"><i /><i /><i /></div>
      <div className="od-loader-orbit od-loader-orbit-two" />
      <div className="od-loader-content">
        <div className="od-loader-brand-shell">
          <div className="od-loader-brand-halo" />
          <div className="od-loader-wordmark" aria-label="OrdinaDeck">
            <img
              className="od-loader-logo"
              src="/brand/ordinadeck-logo.png"
              alt=""
              aria-hidden="true"
            />
            <strong>Ordina<span>Deck</span></strong>
          </div>
        </div>
        <div className="od-loader-status">
          <span className="od-loader-pulse"><i /></span>
          <span>{message}</span>
        </div>
        <div className="od-loader-track" aria-hidden="true">
          {Array.from({ length: 18 }).map((_, i) => (
            <i key={i} className={i <= (step * 4) % 18 ? "active" : ""} />
          ))}
          <span />
        </div>
        <span className="od-loader-caption">YOUR BUSINESS, IN SYNC</span>
      </div>
    </div>
  );
}
