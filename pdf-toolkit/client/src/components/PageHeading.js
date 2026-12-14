import React from 'react';

export default function PageHeading({ eyebrow, title, description, align = 'center', children }) {
  return <header className={`page-heading page-heading-${align}`}>
    {eyebrow && <span className="eyebrow"><span className="status-dot" />{eyebrow}</span>}
    <h1>{title}</h1>
    {description && <p>{description}</p>}
    {children}
  </header>;
}
