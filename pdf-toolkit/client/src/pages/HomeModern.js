import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { FiArrowRight, FiSearch, FiX, FiCheck, FiShield, FiClock, FiLayers, FiEdit3, FiFileText } from 'react-icons/fi';
import { toolCatalog, toolCategories } from '../lib/toolCatalog';
import { useCapabilities } from '../context/CapabilitiesContext';
export default function HomeModern() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All tools');
  const capabilities = useCapabilities();
  const searchTerms = query.trim().toLowerCase().split(/\s+/);
  const tools = toolCatalog.filter(tool => (category === 'All tools' || tool.category === category) && searchTerms.every(term => `${tool.name} ${tool.description}`.toLowerCase().split(/\W+/).some(word => word.startsWith(term))));
  return <div className="home-page">
    <section className="home-hero">
      <div className="home-hero-copy">
        <span className="eyebrow">
          <span className="status-dot" /> A little less paperwork.</span>
        <h1>Your documents.<br />
          <span>More possibilities.</span>
        </h1>
        <p>From a quick conversion to the final edit. Everything you need to work with PDFs, in one easy place.</p>
        <div className="hero-actions">
          <a href="#tools" className="btn-primary">Find your PDF tool <FiArrowRight />
          </a>
          <Link to="/edit-pdf" className="hero-secondary">Open PDF editor <FiEdit3 />
          </Link>
        </div>
        <div className="hero-notes">
          <span>
            <FiCheck /> Start without an account</span>
          <span>
            <FiCheck /> Works in your browser</span>
        </div>
      </div>
      <div className="document-scene" aria-hidden="true">
        <div className="scene-orbit" />
        <div className="scene-file scene-file-back">
          <FiLayers />
          <span>All your pages.<br />Together.</span>
        </div>
        <div className="scene-document">
          <div className="document-topline">
            <span className="document-mark">
              <FiFileText /> PDF</span>
            <span className="document-dots">•••</span>
          </div>
          <div className="document-kicker">YOUR NEXT BIG IDEA</div>
          <div className="document-title">Made for<br />what’s next.</div>
          <div className="document-rule" />
          <div className="document-line" />
          <div className="document-line" />
          <div className="document-line short" />
          <div className="document-chart">
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
          <div className="document-bottom">
            <span>PDF SWIFT</span>
            <span>01 / 03</span>
          </div>
        </div>
        <div className="scene-label">
          <span className="scene-check">
            <FiCheck />
          </span>
          <div>One less thing to do.<small>Convert. Edit. Keep moving.</small>
          </div>
        </div>
        <div className="scene-badge">
          <FiEdit3 /> Make it yours</div>
      </div>
    </section>
    <div className="home-trust">
      <span>
        <FiLayers /> {toolCatalog.length} tools, one workspace</span>
      <span>
        <FiClock /> Temporary files expire after 1 hour</span>
      <span>
        <FiShield /> You control what you share</span>
    </div>
    <section id="tools" className="tool-directory" aria-labelledby="tools-title">
      <div className="directory-heading">
        <div>
          <span className="eyebrow">THE TOOLKIT</span>
          <h2 id="tools-title">What would you like to do?</h2>
          <p>Choose a tool. Add your file. Get on with your day.</p>
        </div>
        <label className="tool-search">
          <FiSearch aria-hidden="true" />
          <span className="sr-only">Search PDF tools</span>
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search tools…" />
          {query && <button aria-label="Clear search" onClick={() => setQuery('')}>
            <FiX />
          </button>}
        </label>
      </div>
      <div className="tool-filters" role="group" aria-label="Filter tools by category">
        {toolCategories.map(item => <button key={item} aria-pressed={category === item} onClick={() => setCategory(item)}>
          {item}{item === 'All tools' && <span>
            {toolCatalog.length}
          </span>}
        </button>)}
      </div>
      <p role="status" className="sr-only">
        {tools.length} tools found</p>
      <div className="tool-grid">
        {tools.map(tool => <Link to={tool.path} key={tool.path} className={`tool-tile ${tool.featured ? 'tool-tile-featured' : ''}`}>
          <div className="tool-tile-top">
            <span className={`tool-symbol tone-${tool.tone}`}>
              <tool.icon />
            </span>
            {tool.featured && <span className="tool-tag">Document Flow</span>}
            <FiArrowRight className="tool-arrow" />
          </div>
          <h3>
            {tool.name}
          </h3>
          <p>
            {tool.description}
          </p>
        </Link>)}
      </div>
      {!tools.length && <div className="search-empty">
        <FiSearch />
        <h3>No tools found for “{query}”</h3>
        <p>Try “Word”, “merge” or another document task.</p>
        <button className="btn-secondary mt-4" onClick={() => {
          setQuery('');
          setCategory('All tools');
        }}>Show all tools</button>
      </div>}
    </section>
    <section className="home-workflow" aria-labelledby="workflow-title">
      <div>
        <span className="eyebrow">LESS FRICTION. MORE DONE.</span>
        <h2 id="workflow-title">From file to finished.<br />In three simple steps.</h2>
        <p>Start free with up to {capabilities.free.conversionsPerHour} conversions per hour and a {capabilities.free.maxFileBytes / 1048576} MB combined upload limit. No installation needed.</p>
        <Link to="/pricing" className="text-link">Compare plans <FiArrowRight />
        </Link>
      </div>
      <ol>
        {[['Choose your tool', 'Convert, organize, edit or protect your document.'], ['Add your files', 'Upload from your device and adjust the options.'], ['Download the result', 'Save your finished file. Signed in? Keep it in cloud storage for 30 days.']].map(([title, description], index) => <li key={title}>
          <span>0{index + 1}
          </span>
          <div>
            <h3>
              {title}
            </h3>
            <p>
              {description}
            </p>
          </div>
        </li>)}
      </ol>
    </section>
    <section className="home-editor-callout">
      <div>
        <span className="eyebrow">ROOM FOR YOUR WORDS</span>
        <h2>A PDF editor that keeps up.</h2>
        <p>Correct existing text with the page editor, or try Document Flow to let body paragraphs continue across pages as you type.</p>
        <Link to="/edit-pdf" className="btn-primary">Explore the editor <FiArrowRight />
        </Link>
      </div>
      <div className="editor-callout-note">
        <FiEdit3 />
        <strong>Small fix or fresh draft?</strong>
        <span>Two editing modes. One place to finish.</span>
        <small>Document Flow works best with single-column text. Use the page editor for complex layouts.</small>
      </div>
    </section>
  </div>;
}
