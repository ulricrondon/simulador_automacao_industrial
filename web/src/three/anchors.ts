import * as THREE from 'three';
import { Comp } from '../model/types';

/** Where a wire enters each component, in the component's local frame. */
export function localAnchor(c: Comp, port: string): [number, number, number] {
  switch (c.type) {
    case 'plc': {
      const n = Number(port.slice(port.startsWith('AI') ? 2 : 1));
      if (port.startsWith('AI')) return [0.24 + n * 0.04, 0.66, 0.15];
      if (port.startsWith('I')) return [-0.3 + n * 0.034, 0.66, 0.15];
      return [-0.02 + n * 0.034, 0.66, 0.15];
    }
    case 'conveyor': return [-Number(c.props.length) / 2 - 0.05, 0.45, -0.42];
    case 'pushbutton': case 'selector': return [0, 0.75, -0.04];
    case 'lamp': return [0, 0.4, 0];
    case 'traffic': case 'pedlight': return [0, 0.5, 0];
    case 'pump': return [-0.2, 0.2, 0];
    case 'valve': return [0, 0.35, 0];
    case 'transmitter': return [0, 0.6, 0];
    case 'heater': case 'pt100': return [0, 1.62, 0];
    case 'fan': return [0.17, 0.4, 0];
    case 'elevator': return [-0.5, 0.3, -0.35];
    case 'flowmeter': return [0, 0.61, 0];
    case 'cylinder': return [0, 0.75, -0.08];
    case 'colorsensor': case 'inductive': return [0, 0.5, 0];
    case 'estop': return [0, 0.75, -0.04];
    case 'hmi': return [0, 0.6, -0.08];
    case 'robot': return [-0.3, 0.2, -0.2];
    case 'cobot': return [-0.12, 0.35, 0];
    case 'table': return [-0.55, 0.6, 0.35];
    case 'motor': return [-0.1, 0.42, 0];
    case 'vfd': return [0, 0.74, 0];
    case 'pot': return [0, 0.75, -0.04];
    case 'ctrlvalve': return [0, 0.8, 0];
    default: return [0, 0.3, 0];
  }
}

export function worldAnchor(c: Comp, port: string): THREE.Vector3 {
  const [x, y, z] = localAnchor(c, port);
  const v = new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), c.rot);
  return v.add(new THREE.Vector3(c.pos[0], c.pos[1], c.pos[2]));
}
