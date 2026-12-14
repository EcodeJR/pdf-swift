import React from 'react';
import { Link } from 'react-router-dom';
import { FiFileText, FiTwitter, FiFacebook, FiLinkedin } from 'react-icons/fi';
export default function Footer() {
  const groups = [['Popular tools', [['Edit PDF', '/edit-pdf'], ['PDF to Word', '/pdf-to-word'], ['Merge PDF', '/merge-pdf'], ['Compress PDF', '/compress-pdf']]], ['PDF Swift', [['Pricing', '/pricing'], ['About us', '/about-us'], ['Contact', '/contact']]], ['The details', [['Privacy policy', '/privacy-policy'], ['Terms of service', '/terms-of-service'], ['Cookie policy', '/cookie-policy']]]];
  return <footer className="site-footer">
    <div className="footer-inner">
      <div className="footer-grid">
        <div>
          <Link to="/" className="brand" aria-label="PDF Swift home">
            <span className="brand-mark">
              <FiFileText />
            </span>
            <span>pdf<span className="brand-light">swift</span>.</span>
          </Link>
          <p>A little less paperwork.<br />More time for what matters.</p>
        </div>
        {groups.map(([title, links]) => <div key={title}>
          <h2>
            {title}
          </h2>
          <ul>
            {links.map(([name, path]) => <li key={path}>
              <Link to={path}>
                {name}
              </Link>
            </li>)}
          </ul>
        </div>)}
      </div>
      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} PDF Swift. All rights reserved.</span>
        <button className="footer-cookie-button" onClick={() => window.dispatchEvent(new Event('open-cookie-preferences'))}>Cookie preferences</button>
        <div className="footer-socials">
          <a href="https://x.com/EcodeJR" target="_blank" rel="noreferrer" aria-label="PDF Swift on X">
            <FiTwitter />
          </a>
          <a href="https://www.facebook.com/share/1ZCZT8PgWR/" target="_blank" rel="noreferrer" aria-label="PDF Swift on Facebook">
            <FiFacebook />
          </a>
          <a href="https://www.linkedin.com/in/emmanuel-dalyop-5b6a1b178" target="_blank" rel="noreferrer" aria-label="PDF Swift on LinkedIn">
            <FiLinkedin />
          </a>
        </div>
      </div>
    </div>
  </footer>;
}
