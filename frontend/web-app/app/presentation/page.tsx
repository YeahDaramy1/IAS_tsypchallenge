"use client";

import { useState } from "react";
import "./presentation.css";

const capabilities = [
  {
    number: "01",
    label: "Signal clarity",
    title: "See the story inside every sample.",
    copy: "Bring pH, conductivity, temperature and turbidity into one calm, readable view.",
    accent: "mint",
  },
  {
    number: "02",
    label: "Spectral intelligence",
    title: "From 18 channels to one confident read.",
    copy: "Estimate fat content from the full spectrum, with a reliability check that tells you when to look again.",
    accent: "blue",
  },
  {
    number: "03",
    label: "Built for the field",
    title: "A smarter loop between sensor and team.",
    copy: "Connect an ESP32, batch measurements, and keep every decision close to the source.",
    accent: "yellow",
  },
];

const sampleData = [
  { label: "pH", value: "6.65", unit: "normal", width: "76%", color: "mint" },
  { label: "EC25", value: "4.79", unit: "mS/cm", width: "63%", color: "blue" },
  { label: "Temp", value: "22.0", unit: "°C", width: "54%", color: "yellow" },
];

function Mark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

function Arrow() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M4 10h11M11 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SpectralWave() {
  return (
    <svg className="spectral-wave" viewBox="0 0 720 190" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="waveLine" x1="0" x2="1">
          <stop offset="0" stopColor="#c5f36b" stopOpacity="0" />
          <stop offset=".26" stopColor="#c5f36b" />
          <stop offset=".7" stopColor="#73c7ff" />
          <stop offset="1" stopColor="#73c7ff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path className="wave wave-one" d="M0 121 C64 120 65 74 124 79 S193 159 247 112 S307 55 358 98 S420 161 468 111 S532 46 583 92 S645 140 720 72" />
      <path className="wave wave-two" d="M0 91 C78 86 85 135 142 130 S205 54 262 84 S325 151 380 116 S435 53 494 78 S550 145 607 124 S670 77 720 109" />
      <path className="wave wave-highlight" d="M0 121 C64 120 65 74 124 79 S193 159 247 112 S307 55 358 98 S420 161 468 111 S532 46 583 92 S645 140 720 72" />
    </svg>
  );
}

export default function Home() {
  const [activeCapability, setActiveCapability] = useState(0);

  return (
    <main className="site-shell">
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />
      <div className="grid-glow" />
      <div className="signal-backdrop" aria-hidden="true">
        <div className="scan-beam" />
        <div className="signal-ring ring-one" />
        <div className="signal-ring ring-two" />
        <div className="particle-field">
          {Array.from({ length: 18 }, (_, index) => <span key={index} className={`particle particle-${index + 1}`} />)}
        </div>
      </div>

      <nav className="nav-wrap" aria-label="Main navigation">
        <a className="wordmark" href="#top" aria-label="MilkScan home"><Mark /><span>milk<span>scan</span></span></a>
        <div className="nav-links">
          <a href="#why">Why MilkScan</a>
          <a href="#signal">The signal</a>
          <a href="#workflow">Workflow</a>
        </div>
        <a className="nav-cta" href="#demo">Explore the signal <Arrow /></a>
      </nav>

      <section className="hero section-pad" id="top">
        <div className="hero-copy">
          <div className="eyebrow"><i /> Milk intelligence, closer to the source</div>
          <h1>Good decisions<br /><em>start in the sample.</em></h1>
          <p className="hero-intro">MilkScan translates the quiet complexity of fresh milk into a clear signal your team can act on—before the guesswork begins.</p>
          <div className="hero-actions">
            <a className="button button-primary" href="#demo">See a live sample <Arrow /></a>
            <a className="text-link" href="#why">How it works <span>↘</span></a>
          </div>
          <div className="hero-note"><span className="pulse-dot" /> Research-grade direction, made for the field</div>
        </div>

        <div className="hero-visual" id="demo">
          <div className="orbit orbit-large" />
          <div className="orbit orbit-small" />
          <div className="orbit-node node-one" />
          <div className="orbit-node node-two" />
          <div className="orbit-node node-three" />
          <div className="sample-card">
            <div className="sample-card-top"><span>LIVE SAMPLE / 001</span><span className="live-tag"><i /> streaming</span></div>
            <div className="sample-heading"><div><span className="mini-label">overall read</span><strong>Habitual</strong></div><span className="read-score">94<span>%</span></span></div>
            <div className="sample-wave-wrap"><SpectralWave /><div className="wave-axis"><span>410 nm</span><span>940 nm</span></div></div>
            <div className="sample-metrics">
              {sampleData.map((item) => <div className="metric" key={item.label}><div className="metric-label"><span>{item.label}</span><small>{item.value} {item.unit}</small></div><div className={`meter meter-${item.color}`}><span style={{ width: item.width }} /></div></div>)}
            </div>
            <div className="sample-foot"><span><b /> sensor array connected</span><span>just now</span></div>
          </div>
          <div className="floating-chip chip-top"><span>18</span> spectral channels</div>
          <div className="floating-chip chip-bottom"><span className="chip-check">✓</span> signal looks familiar</div>
        </div>
      </section>

      <section className="signal-strip" aria-label="MilkScan capabilities">
        <div className="strip-label">One sample.<br /><span>Many signals.</span></div>
        <div className="strip-track"><span>pH</span><b>+</b><span>conductivity</span><b>+</b><span>temperature</span><b>+</b><span>turbidity</span><b>+</b><span>spectra</span></div>
      </section>

      <section className="section-pad why-section" id="why">
        <div className="section-intro"><div className="eyebrow"><i /> Built around the measurement</div><h2>Less noise.<br /><span>More knowing.</span></h2></div>
        <div className="section-detail"><p>Milk quality does not arrive as a single number. It arrives as a pattern. MilkScan helps you read that pattern while it is still close, fresh and actionable.</p><a className="circle-link" href="#signal" aria-label="Explore the signal"><Arrow /></a></div>
      </section>

      <section className="capability-list section-pad" id="signal">
        <div className="capability-tabs" role="tablist" aria-label="MilkScan capabilities">
          {capabilities.map((item, index) => <button key={item.number} className={`capability-tab ${activeCapability === index ? "is-active" : ""}`} onClick={() => setActiveCapability(index)} role="tab" aria-selected={activeCapability === index}><span className="tab-number">{item.number}</span><span><small>{item.label}</small><strong>{item.title}</strong></span><Arrow /></button>)}
        </div>
        <div className={`capability-preview preview-${capabilities[activeCapability].accent}`}>
          <div className="preview-top"><span>MilkScan / insight layer</span><span>0{activeCapability + 1} — 03</span></div>
          <div className="preview-content"><span className="preview-kicker">{capabilities[activeCapability].label}</span><h3>{capabilities[activeCapability].title}</h3><p>{capabilities[activeCapability].copy}</p><div className="preview-bars"><i /><i /><i /><i /><i /></div></div>
        </div>
      </section>

      <section className="workflow-section section-pad" id="workflow">
        <div className="workflow-heading"><div className="eyebrow"><i /> From collection to clarity</div><h2>A calm layer<br />between <em>data</em> and action.</h2></div>
        <div className="workflow-steps"><div><span>01</span><strong>Connect</strong><p>Plug in the sensor stack you already trust.</p></div><div><span>02</span><strong>Read</strong><p>Let the models turn raw signals into context.</p></div><div><span>03</span><strong>Decide</strong><p>Move with a clear read—and know its limits.</p></div></div>
      </section>

      <section className="closing-section section-pad"><div className="closing-glow" /><div className="eyebrow"><i /> The next sample is already waiting</div><h2>Make the invisible<br /><em>useful.</em></h2><a className="button button-light" href="#demo">Explore MilkScan <Arrow /></a><div className="closing-meta"><span>MilkScan AI / research prototype</span><span>© 2026</span></div></section>

      <footer className="footer"><a className="wordmark" href="#top"><Mark /><span>milk<span>scan</span></span></a><span>Signal in. Clarity out.</span><span>Made for the people who keep quality moving.</span></footer>
    </main>
  );
}
