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
  /** point-taught program, only for programmable robots (type 'cobot') */
  program?: CobotProgram;
}

/**
 * Taught point in the robot base frame, like a real teach pendant shows it:
 * X forward, Y to the robot's left, Z height above the floor (metres); RZ tool rotation (degrees).
 */
export interface CobotPoint { name: string; x: number; y: number; z: number; rz: number }
export type CobotStep =
  | { op: 'move'; point: string; speed: number } // linear move, speed in % of 1 m/s
  | { op: 'grip' } // vacuum on: picks the box under the tool
  | { op: 'release' } // vacuum off: the box falls onto whatever is below
  | { op: 'wait'; seconds: number }
  | { op: 'waitInput'; value: boolean } // wait for robot input IN1 from the PLC
  | { op: 'output'; value: boolean }; // set robot output OUT1 to the PLC
export interface CobotProgram { points: CobotPoint[]; steps: CobotStep[]; loop: boolean }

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
