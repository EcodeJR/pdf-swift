import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { initGA } from '../services/analytics';
export default function CookieConsent() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const open = () => setShow(true);
    window.addEventListener('open-cookie-preferences', open);
    const timer = setTimeout(() => {
      if (!localStorage.getItem('cookieConsent')) setShow(true);
    }, 1000);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('open-cookie-preferences', open);
    };
  }, []);
  const choose = accepted => {
    localStorage.setItem('cookieConsent', accepted ? 'accepted' : 'declined');
    localStorage.setItem('cookieConsentDate', new Date().toISOString());
    window.adConsentGranted = accepted;
    window.dispatchEvent(new Event('consentchange'));
    if (accepted) initGA();
    if (window.gtag) window.gtag('consent', 'update', Object.fromEntries(['ad_storage', 'ad_user_data', 'ad_personalization', 'analytics_storage'].map(key => [key, accepted ? 'granted' : 'denied'])));
    setShow(false);
  };
  if (!show) return null;
  return <section className="cookie-panel" aria-label="Cookie preferences">
    <h2>Your privacy, your choice.</h2>
    <p>Essential storage keeps the app working. With your permission, we also use analytics and personalized advertising. You can use the tools either way.</p>
    <Link to="/cookie-policy">Read our cookie policy</Link>
    <div className="cookie-actions">
      <button className="btn-secondary" onClick={() => choose(false)}>Decline</button>
      <button className="btn-primary" onClick={() => choose(true)}>Accept All Cookies</button>
    </div>
  </section>;
}
