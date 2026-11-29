import { Program } from '../engine/logic';

export type Vec3 = [number, number, number];
export type PropValue = number | string | boolean;

/** One placed component in the workplane. */
export interface Comp {
  id: string;
  type: string;
  name: string; // tag shown to the user, e.g. "B1"
  pos: Vec3;
  rot: number; // rotation around Y, radians
  props: Record<string, PropValue>;
}

export interface PortRef { c: string; p: string }
/** A wire always joins one output port to one input port of the same signal kind. */
export interface Wire { id: string; a: PortRef; b: PortRef }

export interface ProjectMeta {
  title: string;
  description?: string;
  template?: string;
  inputs?: string[];
  outputs?: string[];
  challenge?: string;
  /** suggested simulation speed for slow processes (e.g. heating) */
  speed?: number;
}

/** Saved as JSON with the .simind extension. */
export interface ProjectDoc {
  format: 'simind';
  version: 1;
  meta: ProjectMeta;
  components: Comp[];
  wires: Wire[];
  program: Program; // Ladder program of the project's PLC (I0..I7, Q0..Q7)
}

export const PLC_IO = 8;
export const emptyProgram = (): Program => ({ inputCount: PLC_IO, outputCount: PLC_IO, rungs: [] });
