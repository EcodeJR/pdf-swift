import React from 'react';
import { Link } from 'react-router-dom';
import { FiArrowLeft } from 'react-icons/fi';
import { toolCatalog } from '../lib/toolCatalog';
export default function ToolHeader({
  path
}) {
  const tool = toolCatalog.find(item => item.path === path);
  return <header className="tool-page-header">
    <Link to="/#tools" className="tool-back">
      <FiArrowLeft /> All tools</Link>
    <span className={`tool-symbol tone-${tool.tone}`}>
      <tool.icon />
    </span>
    <h1>
      {tool.name}
    </h1>
    <p>
      {tool.description}
    </p>
  </header>;
}
