// Building blocks for the 3D station view: materials, simple shapes and the hexapod.
// Everything is made from three.js primitives; there are no imported models.

import * as THREE from "three";

import { hexNumber, SCENE } from "../theme.ts";

export const PALETTE = {
  background: hexNumber(SCENE.background),
  table: hexNumber(SCENE.table),
  metal: hexNumber(SCENE.metal),
  darkMetal: hexNumber(SCENE.darkMetal),
  chip: hexNumber(SCENE.chip),
  glass: hexNumber(SCENE.glass),
  fibre: hexNumber(SCENE.fibre),
  light: hexNumber(SCENE.light),
  blue: hexNumber(SCENE.blue),
  green: hexNumber(SCENE.green),
  uv: hexNumber(SCENE.uv),
  glueWet: hexNumber(SCENE.glueWet),
  glueCured: hexNumber(SCENE.glueCured),
  submount: hexNumber(SCENE.submount),
  mountPlate: hexNumber(SCENE.mountPlate),
  bracket: hexNumber(SCENE.bracket),
  pad: hexNumber(SCENE.pad),
  leg: hexNumber(SCENE.leg),
  cladding: hexNumber(SCENE.cladding),
  pixelOff: hexNumber(SCENE.pixelOff),
  none: hexNumber(SCENE.none),
};

export function solid(color: number, options: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1, ...options });
}

export function glow(color: number, opacity = 1): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity });
}

export function box(
  size: [number, number, number],
  at: [number, number, number],
  material: THREE.Material,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...at);
  return mesh;
}

const UP = new THREE.Vector3(0, 1, 0);

/** Stretch a unit-height cylinder (or cone) so it runs from `a` to `b`. */
export function placeBetween(mesh: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3): void {
  const direction = new THREE.Vector3().subVectors(b, a);
  const length = direction.length();
  mesh.position.copy(a).addScaledVector(direction, 0.5);
  mesh.scale.set(1, length, 1);
  mesh.quaternion.setFromUnitVectors(UP, direction.normalize());
}

export function rod(
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
  material: THREE.Material,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 1, 16), material);
  placeBetween(mesh, a, b);
  return mesh;
}

/** A translucent cone of light from a lamp to the spot it illuminates. */
export function lightCone(from: THREE.Vector3, to: THREE.Vector3, spread: number, color: number) {
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  // narrow end at the lamp (`from`), wide end on the part (`to`)
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(spread, 0.05, 1, 24, 1, true), material);
  placeBetween(mesh, from, to);
  return mesh;
}

/**
 * A six-legged positioning stage. The base is fixed to the table; the platform is rigidly
 * attached to whatever tool group it is added to, and the legs stretch to follow it.
 */
export class Hexapod {
  readonly base = new THREE.Group();
  readonly platform = new THREE.Group();
  readonly legs = new THREE.Group();
  private baseAnchors: THREE.Vector3[] = [];
  private platformAnchors: THREE.Vector3[] = [];

  constructor(center: THREE.Vector3, height: number, baseRadius: number, platformRadius: number) {
    const metal = solid(PALETTE.metal, { metalness: 0.6, roughness: 0.35 });
    const dark = solid(PALETTE.darkMetal, { metalness: 0.5, roughness: 0.5 });
    const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(baseRadius, baseRadius, 0.5, 40), dark);
    basePlate.position.copy(center).add(new THREE.Vector3(0, 0.25, 0));
    this.base.add(basePlate);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(platformRadius, platformRadius, 0.4, 40), metal);
    top.position.copy(center).add(new THREE.Vector3(0, height, 0));
    this.platform.add(top);

    const legMaterial = solid(PALETTE.leg, { metalness: 0.7, roughness: 0.3 });
    for (let pair = 0; pair < 3; pair++) {
      for (const side of [-1, 1]) {
        const baseAngle = (pair * 2 * Math.PI) / 3 + side * 0.22;
        const platformAngle = (pair * 2 * Math.PI) / 3 + side * (Math.PI / 3 - 0.2);
        const low = new THREE.Vector3(
          center.x + 0.85 * baseRadius * Math.cos(baseAngle),
          center.y + 0.5,
          center.z + 0.85 * baseRadius * Math.sin(baseAngle),
        );
        const high = new THREE.Vector3(
          center.x + 0.85 * platformRadius * Math.cos(platformAngle),
          center.y + height - 0.2,
          center.z + 0.85 * platformRadius * Math.sin(platformAngle),
        );
        this.baseAnchors.push(low);
        this.platformAnchors.push(high);
        this.legs.add(rod(low, high, 0.2, legMaterial));
        const joint = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), dark);
        joint.position.copy(low);
        this.base.add(joint);
      }
    }
  }

  /** Re-aim the legs after the tool group (which carries the platform) has moved. */
  follow(tool: THREE.Object3D): void {
    tool.updateMatrixWorld(true);
    this.legs.children.forEach((leg, index) => {
      const high = this.platformAnchors[index].clone().applyMatrix4(tool.matrixWorld);
      placeBetween(leg, this.baseAnchors[index], high);
    });
  }
}

/** Squash a huge range into something visible: tiny errors are magnified, big ones compressed. */
export function exaggerate(value: number, small: number, largest: number, shown: number): number {
  return (shown * Math.asinh(value / small)) / Math.asinh(largest / small);
}

/** The reverse of `exaggerate`: the true value behind a drawn one. */
export function unexaggerate(drawn: number, small: number, largest: number, shown: number): number {
  return small * Math.sinh((drawn * Math.asinh(largest / small)) / shown);
}

/** Dispose of every geometry and material under an object. */
export function disposeTree(object: THREE.Object3D): void {
  object.traverse((node) => {
    const mesh = node as THREE.Mesh;
    mesh.geometry?.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) material.forEach((m) => m.dispose());
    else material?.dispose();
  });
}
