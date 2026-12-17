import React from 'react';
import { Link } from 'react-router-dom';
import { FiArrowLeft } from 'react-icons/fi';
import { toolCatalog } from '../lib/toolCatalog';
import { useCapabilities } from '../context/CapabilitiesContext';
export default function ToolHeader({
  path
}) {
  const tool = toolCatalog.find(item => item.path === path);
  const { operations } = useCapabilities();
  const unavailable = operations?.disabledTools?.includes(path.slice(1));
  return <header className="tool-page-header">
    <Link to="/#tools" className="tool-back">
      <FiArrowLeft /> All tools</Link>
    <span className={`tool-symbol tone-${tool.tone}`}>
      <tool.icon />
    </span>
    <span className="eyebrow">{tool.category} your documents</span>
    <h1>
      {tool.name}
    </h1>
    <p>
      {tool.description}
    </p>
    {unavailable && <p role="status">This tool is temporarily unavailable. Please try another tool or return later.</p>}
    <ol className="tool-journey" aria-label="Your document workflow">
      {['Add your file', 'Make it yours', 'Download the result'].map((step, index) => <li key={step}><span>{String(index + 1).padStart(2, '0')}</span>{step}</li>)}
    </ol>
  </header>;
}
