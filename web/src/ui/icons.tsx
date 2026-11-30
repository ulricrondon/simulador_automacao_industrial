// Small line-art thumbnails for the component library (40x40 viewBox).
const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };

const shapes: Record<string, JSX.Element> = {
  cylinder: (<g {...S}><rect x="4" y="15" width="20" height="10" rx="2" fill="#c9ced6" /><path d="M24 20h8" strokeWidth="2.4" /><rect x="32" y="13" width="3" height="14" fill="#f2b705" /><rect x="9" y="9" width="10" height="6" fill="#222" /><path d="M14 25v11" /></g>),
  colorsensor: (<g {...S}><rect x="12" y="10" width="14" height="12" rx="2" fill="#d4d7d2" /><circle cx="19" cy="16" r="3" fill="#2c6fd1" /><path d="M19 22v14" /><path d="M28 14l6-3M28 18h6M28 22l6 3" /></g>),
  inductive: (<g {...S}><rect x="10" y="13" width="18" height="8" rx="1" fill="#b5893b" /><rect x="28" y="13" width="3" height="8" fill="#222" /><path d="M14 21v15" /><path d="M33 12l3-2M33 17h4M33 22l3 2" /></g>),
  estop: (<g {...S}><rect x="11" y="12" width="18" height="16" rx="2" fill="#f2b705" /><path d="M13 20a7 7 0 0 1 14 0z" fill="#d61f1f" /><path d="M20 28v8" /></g>),
  hmi: (<g {...S}><rect x="6" y="6" width="28" height="20" rx="2" fill="#222" /><rect x="9" y="9" width="10" height="6" fill="#4ade80" /><rect x="22" y="9" width="9" height="6" fill="#2c6fd1" /><rect x="9" y="18" width="22" height="5" fill="#8e979f" /><path d="M20 26v10M14 36h12" /></g>),
  cobot: (<g {...S}><rect x="9" y="33" width="10" height="3" fill="#8e979f" /><path d="M14 33V25" strokeWidth="4" stroke="#8e979f" /><circle cx="14" cy="23" r="3" fill="#1f3b5c" /><path d="M14 23L20 11L31 15" strokeWidth="3.6" stroke="#c9ced6" /><circle cx="20" cy="11" r="2.6" fill="#1f3b5c" /><circle cx="31" cy="15" r="2.2" fill="#1f3b5c" /><path d="M31 17v6M28 24h6" /></g>),
  table: (<g {...S}><rect x="4" y="16" width="32" height="4" fill="#d8dcd6" /><path d="M7 20v14M33 20v14" strokeWidth="2.2" /><rect x="8" y="9" width="7" height="7" fill="#b98c5a" /><rect x="17" y="9" width="7" height="7" fill="#b98c5a" /></g>),
  robot: (<g {...S}><rect x="8" y="32" width="14" height="4" fill="#3a3f45" /><path d="M15 32v-6" strokeWidth="4" stroke="#3a3f45" /><path d="M15 24L22 9L33 14" strokeWidth="3.4" stroke="#2d63a6" /><path d="M33 14v8" /><rect x="29" y="22" width="8" height="2.5" fill="#8e979f" /><rect x="29.5" y="25" width="7" height="6" fill="#b98c5a" /></g>),
  pallet: (<g {...S}><path d="M4 32h32M4 36h32M7 32v4M20 32v4M33 32v4" stroke="#a07a45" strokeWidth="2" /><rect x="8" y="22" width="11" height="9" fill="#b98c5a" /><rect x="21" y="22" width="11" height="9" fill="#b98c5a" /><rect x="14" y="12" width="11" height="9" fill="#b98c5a" /></g>),
  fence: (<g {...S}><path d="M6 6v30M34 6v30" stroke="#f2b705" strokeWidth="3" /><path d="M6 10h28M6 34h28M10 10v24M14 10v24M18 10v24M22 10v24M26 10v24M30 10v24M6 16h28M6 22h28M6 28h28" strokeWidth="0.8" /></g>),
  motor: (<g {...S}><rect x="6" y="14" width="18" height="14" rx="3" fill="#1f55a8" /><path d="M24 21h5" /><circle cx="32" cy="21" r="6" fill="#8e979f" /><rect x="2" y="17" width="4" height="8" fill="#222" /><path d="M4 32h32" /></g>),
  vfd: (<g {...S}><rect x="11" y="4" width="18" height="28" rx="2" fill="#222" /><rect x="14" y="8" width="12" height="7" fill="#4ade80" /><path d="M15 20h2M19 20h2M23 20h2" stroke="#fff" /><path d="M20 32v4" /></g>),
  pot: (<g {...S}><rect x="12" y="8" width="16" height="20" rx="2" fill="#d4d7d2" /><circle cx="20" cy="20" r="5" fill="#222" /><path d="M20 20l3-3" stroke="#fff" /><rect x="15" y="10" width="10" height="3" fill="#4ade80" /><path d="M20 28v8" /></g>),
  flowmeter: (<g {...S}><path d="M3 26h34" strokeWidth="3" /><rect x="13" y="20" width="14" height="12" rx="3" fill="#1f55a8" /><rect x="15" y="7" width="10" height="8" rx="1" fill="#d4d7d2" /><path d="M20 15v5" /><path d="M30 12l2-2 2 2-2 2z" fill="#22c55e" /></g>),
  ctrlvalve: (<g {...S}><path d="M3 30h34" strokeWidth="3" /><path d="M10 24l10 6-10 6zM30 24l-10 6 10 6z" fill="#b5893b" /><path d="M20 30V16" /><rect x="13" y="5" width="14" height="11" rx="2" fill="#1f55a8" /><path d="M31 8v6M29 10l2-2 2 2" /></g>),
  elevator: (<g {...S}><path d="M8 37V4M32 37V4M8 4h24M8 21h24" /><rect x="12" y="9" width="16" height="10" fill="#d4d7d2" /><path d="M20 4v5" /><path d="M36 10l-2-3-2 3M36 30l-2 3-2-3" /></g>),
  heater: (<g {...S}><rect x="15" y="4" width="10" height="7" rx="1" fill="#d4d7d2" /><path d="M17 11v20a3 3 0 0 0 6 0V11" stroke="#e8590c" strokeWidth="2.2" /><path d="M10 36h20" /></g>),
  fan: (<g {...S}><circle cx="20" cy="18" r="12" /><path d="M20 18c0-6 6-8 6-3s-6 3-6 3zM20 18c-5 3-9-1-5-3s5 3 5 3zM20 18c4 4 0 9-2 5s2-5 2-5z" fill="#8e979f" /><path d="M14 30l-3 6M26 30l3 6" /></g>),
  pt100: (<g {...S}><rect x="15" y="4" width="10" height="8" rx="3" fill="#d4d7d2" /><path d="M20 12v20" strokeWidth="2.4" /><circle cx="20" cy="33" r="3" fill="#e8590c" /></g>),
  plc: (<g {...S}><rect x="9" y="5" width="22" height="28" rx="2" /><rect x="13" y="9" width="14" height="8" fill="#cfe3ec" /><path d="M13 22h2M17 22h2M21 22h2M25 22h2M13 26h2M17 26h2M21 26h2M25 26h2" /><path d="M12 33v3M28 33v3" /></g>),
  pushbutton: (<g {...S}><rect x="12" y="10" width="16" height="16" rx="2" fill="#f2b705" /><circle cx="20" cy="18" r="5" fill="#22c55e" /><path d="M20 26v10M15 36h10" /></g>),
  selector: (<g {...S}><rect x="12" y="10" width="16" height="16" rx="2" fill="#f2b705" /><circle cx="20" cy="18" r="5" fill="#222" /><path d="M17 15l6 6" stroke="#fff" /><path d="M20 26v10M15 36h10" /></g>),
  lamp: (<g {...S}><path d="M14 18a6 6 0 0 1 12 0v2H14z" fill="#22c55e" /><path d="M20 20v16M15 36h10M20 6v3M11 10l2 2M29 10l-2 2" /></g>),
  traffic: (<g {...S}><rect x="14" y="3" width="12" height="24" rx="2" fill="#222" /><circle cx="20" cy="8" r="2.6" fill="#ef2b2b" /><circle cx="20" cy="15" r="2.6" fill="#f5b301" /><circle cx="20" cy="22" r="2.6" fill="#22c55e" /><path d="M20 27v10" /></g>),
  pedlight: (<g {...S}><rect x="14" y="7" width="12" height="17" rx="2" fill="#222" /><circle cx="20" cy="12" r="2.6" fill="#ef2b2b" /><circle cx="20" cy="19" r="2.6" fill="#22c55e" /><path d="M20 24v13" /></g>),
  conveyor: (<g {...S}><rect x="4" y="18" width="32" height="6" rx="3" fill="#333" /><circle cx="7" cy="21" r="2" /><circle cx="33" cy="21" r="2" /><rect x="15" y="11" width="9" height="7" fill="#b98c5a" /><path d="M8 24v10M32 24v10" /><rect x="2" y="26" width="6" height="6" rx="1" fill="#1f55a8" /></g>),
  feeder: (<g {...S}><path d="M12 4v22M28 4v22M12 4h16" /><rect x="15" y="8" width="10" height="7" fill="#b98c5a" /><rect x="15" y="16" width="10" height="7" fill="#b98c5a" /><rect x="5" y="28" width="30" height="4" rx="2" fill="#333" /></g>),
  photo: (<g {...S}><rect x="6" y="14" width="7" height="9" rx="1" fill="#1f55a8" /><path d="M13 18.5h20" stroke="#ef2b2b" strokeDasharray="2 2" /><rect x="33" y="15" width="3" height="7" fill="#222" /><path d="M9.5 23v13M34.5 22v14" /></g>),
  tank: (<g {...S}><path d="M10 8v22a10 4 0 0 0 20 0V8" /><ellipse cx="20" cy="8" rx="10" ry="4" /><path d="M10 20a10 4 0 0 0 20 0v10a10 4 0 0 1-20 0z" fill="#3d8fd6" stroke="none" /></g>),
  pump: (<g {...S}><rect x="5" y="16" width="16" height="12" rx="3" fill="#1f55a8" /><circle cx="27" cy="22" r="6" fill="#1f55a8" /><path d="M27 16V8h6M4 32h32" /></g>),
  valve: (<g {...S}><path d="M6 26l10-6v12zM34 26l-10-6v12z" fill="#b5893b" /><path d="M20 26v-8" /><rect x="15" y="9" width="10" height="9" fill="#222" /></g>),
  level: (<g {...S}><path d="M14 4v32" /><path d="M8 22h24" stroke="#3d8fd6" strokeDasharray="3 2" /><rect x="11" y="17" width="6" height="10" rx="3" fill="#f2b705" /></g>),
  transmitter: (<g {...S}><rect x="12" y="6" width="16" height="12" rx="2" fill="#d4d7d2" /><rect x="15" y="9" width="10" height="5" fill="#4ade80" /><path d="M20 18v18M15 36h10" /></g>),
};

export function CompIcon({ type, size = 36 }: { type: string; size?: number }) {
  return <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true">{shapes[type] ?? <circle cx="20" cy="20" r="10" {...S} />}</svg>;
}
