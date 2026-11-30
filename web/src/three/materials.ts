import * as THREE from 'three';

// Shared PBR materials: industrial look (anodised aluminium, RAL 7035 cabinets, blue motors).
const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);

export const M = {
  alu: std({ color: '#c9cfd6', metalness: 0.85, roughness: 0.32 }),
  aluDark: std({ color: '#8e979f', metalness: 0.8, roughness: 0.38 }),
  steel: std({ color: '#5b636b', metalness: 0.75, roughness: 0.4 }),
  black: std({ color: '#1e2124', metalness: 0.2, roughness: 0.6 }),
  rubber: std({ color: '#222426', metalness: 0, roughness: 0.92 }),
  cabinet: std({ color: '#d4d7d2', metalness: 0.15, roughness: 0.55 }),
  cabinetDark: std({ color: '#a9ada8', metalness: 0.2, roughness: 0.5 }),
  motorBlue: std({ color: '#1f55a8', metalness: 0.45, roughness: 0.42 }),
  yellowBox: std({ color: '#f2b705', metalness: 0.1, roughness: 0.5 }),
  cardboard: std({ color: '#b98c5a', metalness: 0, roughness: 0.85 }),
  blueBox: std({ color: '#2c6fd1', metalness: 0.05, roughness: 0.45 }),
  metalBox: std({ color: '#9aa3ab', metalness: 0.9, roughness: 0.28 }),
  tape: std({ color: '#d9c39a', metalness: 0, roughness: 0.5 }),
  brass: std({ color: '#b5893b', metalness: 0.9, roughness: 0.3 }),
  pipe: std({ color: '#d9dcdf', metalness: 0.3, roughness: 0.35 }),
  copper: std({ color: '#b87333', metalness: 0.9, roughness: 0.35 }),
  screen: std({ color: '#0f2a33', metalness: 0.1, roughness: 0.25, emissive: '#0d4d5c', emissiveIntensity: 0.6 }),
  concrete: std({ color: '#b9bcbf', metalness: 0, roughness: 0.95 }),
  acrylic: new THREE.MeshPhysicalMaterial({ color: '#dfeef8', metalness: 0, roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
  water: new THREE.MeshPhysicalMaterial({ color: '#2f86d4', metalness: 0, roughness: 0.1, transparent: true, opacity: 0.88, clearcoat: 1 }),
};

export const LAMP: Record<string, string> = {
  green: '#22c55e', red: '#ef2b2b', yellow: '#f5b301', blue: '#2f7bf0', white: '#f4f4f0',
};

/** Lens material that glows when on; one instance per lamp so it can change independently. */
export const lensMaterial = (color: string) =>
  new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0, roughness: 0.25, metalness: 0, transparent: true, opacity: 0.9 });

/** Material of a box by kind (cardboard, blue plastic, metal part). */
export const boxMat = (kind?: string) => (kind === 'azul' ? M.blueBox : kind === 'metal' ? M.metalBox : M.cardboard);
