// Wiring directly on the workbench: click a device port, then a PLC terminal (or the other way round).
import { useState } from 'react';
import { ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { actions, useStore } from '../store';
import { DEF, PortDef } from '../model/catalog';
import { Comp, ProjectDoc } from '../model/types';
import { worldAnchor } from './anchors';

interface Marker { c: Comp; port: PortDef; pos: THREE.Vector3; plc: boolean }

/** PLC terminal accepted by a device port (same kind, opposite direction). */
export function compatible(dev: PortDef, plcPort: string) {
  if (dev.kind === 'analog') return dev.dir === 'out' && plcPort.startsWith('AI');
  return dev.dir === 'out' ? /^I\d$/.test(plcPort) : plcPort.startsWith('Q');
}

function markers(doc: ProjectDoc): Marker[] {
  const out: Marker[] = [];
  for (const c of doc.components) {
    const ports = DEF[c.type].ports;
    ports.forEach((p, i) => {
      const pos = worldAnchor(c, p.id);
      if (c.type !== 'plc') pos.y += 0.09 + i * 0.075; // stack the ports of one device above its wire entry
      else pos.z += 0.06;
      out.push({ c, port: p, pos, plc: c.type === 'plc' });
    });
  }
  return out;
}

const isWired = (doc: ProjectDoc, c: string, p: string) => doc.wires.some((w) => (w.a.c === c && w.a.p === p) || (w.b.c === c && w.b.p === p));

export function WireMode() {
  const { doc, wiring } = useStore();
  const [hover, setHover] = useState<string | null>(null);
  if (!wiring.active) return null;
  const plc = doc.components.find((c) => c.type === 'plc');
  const from = wiring.from;
  const fromDef = from ? DEF[doc.components.find((c) => c.id === from.c)?.type ?? '']?.ports.find((p) => p.id === from.p) : undefined;
  const fromIsPlc = !!from && from.c === plc?.id;

  const click = (m: Marker) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (!plc) { actions.fail('Adicione um CLP à bancada antes de ligar os fios.'); return; }
    if (!from) { actions.setWiringFrom({ c: m.c.id, p: m.port.id }); return; }
    if (from.c === m.c.id && from.p === m.port.id) { actions.setWiringFrom(null); return; }
    const dev = m.plc ? from : { c: m.c.id, p: m.port.id };
    const term = m.plc ? m.port.id : from.p;
    const devComp = doc.components.find((c) => c.id === dev.c);
    const devPort = devComp && DEF[devComp.type].ports.find((p) => p.id === dev.p);
    if (m.plc === fromIsPlc || !devPort || devComp?.type === 'plc') {
      actions.fail('Ligue sempre uma porta de equipamento a um borne do CLP.');
      return;
    }
    if (!compatible(devPort, term)) {
      actions.fail(`"${devPort.label}" ${devPort.dir === 'out' ? 'envia sinal' : 'recebe sinal'} ${devPort.kind === 'analog' ? 'analógico' : 'digital'}: use ${devPort.kind === 'analog' ? 'uma entrada AI' : devPort.dir === 'out' ? 'uma entrada I' : 'uma saída Q'} do CLP.`);
      return;
    }
    actions.connect(dev.c, dev.p, plc.id, term);
    actions.setWiringFrom(null);
  };

  return (
    <group>
      {markers(doc).map((m) => {
        const key = `${m.c.id}.${m.port.id}`;
        const selected = from?.c === m.c.id && from.p === m.port.id;
        let ok = true;
        if (from && fromDef && !selected) {
          if (fromIsPlc) ok = !m.plc && compatible(m.port, from.p);
          else ok = m.plc && compatible(fromDef, m.port.id);
        }
        const color = selected ? '#f5b301' : m.plc ? (m.port.id.startsWith('Q') ? '#d9480f' : m.port.id.startsWith('AI') ? '#7c3aed' : '#1d5fd1') : m.port.dir === 'out' ? '#1d5fd1' : '#d9480f';
        const wired = isWired(doc, m.c.id, m.port.id);
        const showTag = m.plc ? !from || ok : hover === key || selected || (from && ok && !m.plc);
        return (
          <group key={key} position={m.pos}>
            <mesh onClick={click(m)} onPointerOver={(e) => { e.stopPropagation(); setHover(key); document.body.style.cursor = 'pointer'; }}
              onPointerOut={() => { setHover(null); document.body.style.cursor = ''; }}>
              <sphereGeometry args={[m.plc ? 0.016 : 0.028, 14, 10]} />
              <meshBasicMaterial color={color} transparent opacity={from && !ok && !selected ? 0.18 : 1} />
            </mesh>
            {wired && !m.plc && <mesh><torusGeometry args={[0.038, 0.005, 6, 20]} /><meshBasicMaterial color="#16a34a" /></mesh>}
            {showTag && (
              <Html center position={[0, m.plc ? -0.045 : 0.05, 0]} distanceFactor={m.plc ? 3 : 5} zIndexRange={[8, 0]} pointerEvents="none">
                <div className={`port-tag ${m.plc ? 'plc' : ''} ${selected ? 'sel' : ''}`}>{m.plc ? m.port.id : `${m.c.name.split(' ')[0]} · ${m.port.label}`}</div>
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
}
