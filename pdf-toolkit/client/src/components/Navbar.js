import React, { useState, useRef, useEffect } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { FiMenu, FiX, FiUser, FiLogOut, FiSettings, FiFolder, FiChevronDown, FiFileText, FiArrowUpRight } from 'react-icons/fi';
import { useAuth } from '../context/AuthContext';
import { toolCatalog, toolCategories } from '../lib/toolCatalog';
export default function Navbar() {
  const [open, setOpen] = useState(null);
  const {
    isAuthenticated,
    user,
    logout
  } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const navRef = useRef(null);
  const trigger = useRef(null);
  useEffect(() => setOpen(null), [location.pathname]);
  useEffect(() => {
    const outside = event => {
      if (!navRef.current?.contains(event.target)) setOpen(null);
    };
    const escape = event => {
      if (event.key === 'Escape' && open) {
        setOpen(null);
        trigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  const toggle = (name, event) => {
    trigger.current = event.currentTarget;
    setOpen(open === name ? null : name);
  };
  const signOut = () => {
    logout();
    setOpen(null);
    navigate('/');
  };
  const accountLinks = <>
    <NavLink to="/dashboard">
      <FiUser />Dashboard</NavLink>
    <NavLink to="/my-files">
      <FiFolder />My files</NavLink>
    <NavLink to="/settings">
      <FiSettings />Settings</NavLink>
    <button onClick={signOut} className="nav-signout">
      <FiLogOut />Sign out</button>
  </>;
  return <nav ref={navRef} className="site-nav" aria-label="Main navigation" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(null);
  }}>
    <div className="nav-inner">
      <Link to="/" className="brand" aria-label="PDF Swift home">
        <span className="brand-mark">
          <FiFileText />
        </span>
        <span>pdf<span className="brand-light">swift</span>
          <span className="brand-period">.</span>
        </span>
      </Link>
      <div className="desktop-nav">
        <button onClick={event => toggle('tools', event)} aria-expanded={open === 'tools'} aria-controls="desktop-tools" className={open === 'tools' ? 'nav-active' : ''}>All tools <FiChevronDown />
        </button>
    {open === 'tools' && <div id="desktop-tools" className="tools-menu">
      {toolCategories.slice(1).map(category => <div key={category}>
        <p>
          {category}
        </p>
        {toolCatalog.filter(tool => tool.category === category).map(tool => <NavLink to={tool.path} key={tool.path}>
          <tool.icon />
          {tool.name}
        </NavLink>)}
      </div>)}
    </div>}
        <NavLink to="/edit-pdf">PDF editor</NavLink>
        <NavLink to="/pricing">Pricing</NavLink>
      </div>
      <div className="desktop-account">
        {isAuthenticated ? <div className="relative">
          <button className="account-trigger" onClick={event => toggle('account', event)} aria-expanded={open === 'account'} aria-controls="account-links">
            <span className="account-avatar">
              {(user?.name || user?.email || 'U')[0].toUpperCase()}
            </span>
            <span className="truncate max-w-[140px]">
              {user?.name || 'My account'}
            </span>
            <FiChevronDown />
          </button>
          {open === 'account' && <div id="account-links" className="account-menu">
            {user?.isPremium && <span className="account-plan">Premium account</span>}{accountLinks}
          </div>}
        </div> : <>
          <Link to="/login" className="nav-login">Sign in</Link>
          <Link to="/register" className="nav-signup">Create account <FiArrowUpRight />
          </Link>
        </>}
      </div>
      <button className="mobile-toggle" aria-label={open === 'mobile' ? 'Close navigation' : 'Open navigation'} aria-expanded={open === 'mobile'} aria-controls="mobile-navigation" onClick={event => toggle('mobile', event)}>
        {open === 'mobile' ? <FiX /> : <FiMenu />}
      </button>
    </div>
    {open === 'mobile' && <div id="mobile-navigation" className="mobile-navigation">
      <NavLink to="/pricing">Pricing</NavLink>
      <details open>
        <summary>All PDF tools</summary>
        <div className="mobile-tools">
          {toolCatalog.map(tool => <NavLink to={tool.path} key={tool.path}>
            <tool.icon />
            {tool.name}
          </NavLink>)}
        </div>
      </details>
      <div className="mobile-account">
        {isAuthenticated ? accountLinks : <>
          <Link to="/login">Sign in</Link>
          <Link to="/register" className="nav-signup">Create account <FiArrowUpRight />
          </Link>
        </>}
      </div>
    </div>}
  </nav>;
}
