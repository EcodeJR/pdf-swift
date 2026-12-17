import React from 'react';
import { useCapabilities } from '../context/CapabilitiesContext';

export default function ServiceNotice() {
  const { operations } = useCapabilities();
  const message = operations?.maintenance ? operations.maintenanceMessage : operations?.announcement;
  return message ? <div role="status" style={{ background: '#eef4e7', color: '#254d30', borderBottom: '1px solid #d6e3cb', padding: '12px 24px', fontSize: 13, textAlign: 'center' }}>{message}</div> : null;
}
