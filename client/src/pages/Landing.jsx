import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/useAuth.js';
import PublicLayout, { Banner } from '../components/PublicLayout.jsx';
import { Challenges, LocalEvents, Rallies } from '../components/LandingBoxes.jsx';
import WeatherBar from '../components/WeatherBar.jsx';
import { savedState, saveState } from '../data/states.js';

// The public front page at /, built from the profile page. Log in and
// Create account are in the header's top-right corner. Under the banner:
// the value statement, then three boxes (Local Events, Motorcycle Rallies,
// Ride Challenges), what RideReady does, About Me, the quote, and current
// weather at the bottom. The day/night toggle is in the header.
const FEATURES = [
  { title: 'Your garage', text: 'Every bike, trike, Spyder and Slingshot you own in one place, with its mileage and a quick way to log a service.' },
  { title: 'Maintenance records', text: 'Tick off the services you did and they’re saved to that vehicle for good, with the date, mileage, cost and shop.' },
  { title: 'Maintenance schedule', text: 'Set how often each job is due, by miles or by months. RideReady tells you what’s coming up and what’s overdue.' },
  { title: 'Recall checks', text: 'Check each vehicle against the U.S. government’s recall database (NHTSA) with one tap.' },
  { title: 'Documents', text: 'Registration, insurance, inspection and warranty, each with its expiry date, so nothing lapses quietly.' },
  { title: 'Parts & specs', text: 'Oil, tires and pressures, chain, spark plug, battery and torque specs: what your bike takes, at the parts counter.' },
];

export default function Landing() {
  const { isLoggedIn } = useAuth();
  // The state Local Events shows, and Rallies puts first; remembered.
  const [state, setState] = useState(savedState);
  const pickState = (code) => {
    setState(code);
    saveState(code);
  };

  return (
    <PublicLayout>
      <main id="main">
        <section className="hero" aria-labelledby="hero-heading">
          <Banner priority />
          <div className="site-container hero-inner">
            <h1 id="hero-heading" className="hero-title">Keep every ride road-ready.</h1>
            <p className="hero-lead">
              Maintenance records, service reminders, recall checks and your documents for motorcycles,
              trikes, Can-Am Spyders and Polaris Slingshots, all in one place.
            </p>
            {isLoggedIn && (
              <p className="hero-actions">
                <Link className="pill pill-primary" to="/bikes">Go to my garage</Link>
              </p>
            )}
          </div>
          <div className="road-line" aria-hidden="true" />
        </section>

        <div className="site-section boxes-section">
          <div className="site-container info-boxes">
            <LocalEvents state={state} onStateChange={pickState} />
            <Rallies state={state} />
            <Challenges />
          </div>
        </div>

        <section className="site-section" aria-labelledby="features-heading">
          <div className="site-container">
            <h2 id="features-heading">What RideReady does</h2>
            <ul className="feature-grid">
              {FEATURES.map((f) => (
                <li key={f.title} className="feature-card">
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="site-section section-band" aria-labelledby="about-heading">
          <div className="site-container about-grid">
            <img className="about-photo" src="/images/eric-hooker.jpg" width="360" height="480" loading="lazy"
                 alt="Eric Hooker taking a selfie beside the “Welcome to California, Sierra County Line” sign, with motorcycles and trikes parked along the mountain road behind him." />
            <div className="prose">
              <h2 id="about-heading">About Me</h2>
              <p>
                I’m Eric Hooker, a logistician by trade who spends my days keeping supplies, schedules, and
                people moving in the right direction. When I’m off the clock, you’ll usually find me on my
                motorcycle chasing open roads.
              </p>
              <p>
                Lately I’ve been channeling that same curiosity into artificial intelligence, learning to build
                practical AI tools that make everyday work simpler, faster, and smarter. RideReady is one of them.
              </p>
            </div>
          </div>
        </section>

        <section className="site-section" aria-labelledby="quote-heading">
          <div className="site-container">
            <h2 id="quote-heading" className="visually-hidden">Favorite quote</h2>
            <figure className="quote">
              <blockquote>
                <p>Amateurs talk strategy. Professionals talk logistics.</p>
              </blockquote>
              <figcaption>&mdash; <cite>Often attributed to General Omar Bradley</cite></figcaption>
            </figure>
          </div>
        </section>

        {!isLoggedIn && (
          <section className="site-section section-band" aria-labelledby="start-heading">
            <div className="site-container start">
              <h2 id="start-heading">Ready to ride?</h2>
              <p>Add your first bike in under a minute.</p>
              <p className="hero-actions">
                <Link className="pill pill-primary" to="/signup">Create a free account</Link>
                <Link className="pill pill-outline" to="/login">I already have an account</Link>
              </p>
            </div>
          </section>
        )}
        <WeatherBar onStateFound={(code) => { if (!state) pickState(code); }} />
      </main>
    </PublicLayout>
  );
}
