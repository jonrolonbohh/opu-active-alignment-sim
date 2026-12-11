// The two assemblies shown in the station view. Each "rig" owns its parts and knows how to
// show a step of the process: where the part is, which channels are lit, what the glue is doing.

import * as THREE from "three";

import { SETTLE_SECONDS } from "../pacing.ts";
import type { StepEvent, Trace } from "../trace.ts";
import { METASURFACE_MICROSCOPE } from "./microscope-math.ts";
import type { MicroscopeSpec } from "./microscope-math.ts";
import { Glide } from "./motion.ts";
import { box, exaggerate, glow, Hexapod, lightCone, PALETTE, rod, solid, unexaggerate } from "./parts.ts";

export interface Label {
  text: string;
  at: THREE.Vector3;
  /** Follow this object (label position is given in its local frame). */
  parent?: THREE.Object3D;
}

/**
 * How one pose axis is drawn: an error of `largest` is drawn `shown` big, and errors below
 * `small` are magnified in proportion (above it they are squeezed together).
 *
 * `small` sits near the size of the search's first trial move. Set much lower, every later,
 * smaller trial is blown up to look as big as the first, and the part (and the hexapod at the far
 * end of the gripper arm) is thrown about for the whole search. Set here, the trial moves get
 * visibly smaller round by round until the part sits still. Tilts are kept to about 2 degrees,
 * because a tilt of the part swings the hexapod through the length of the arm.
 * The microscope inset shows what is too small to see here.
 */
interface AxisDisplay {
  small: number;
  largest: number;
  shown: number;
}

export abstract class Rig {
  readonly group = new THREE.Group();
  /** The component being aligned. */
  readonly part = new THREE.Group();
  /** Gripper and hexapod platform: moves with the part until the fixture lets go. */
  readonly tool = new THREE.Group();
  readonly labels: Label[] = [];
  abstract readonly camera: { position: [number, number, number]; target: [number, number, number] };
  abstract readonly microscope: MicroscopeSpec;
  abstract readonly note: string;
  protected abstract readonly display: AxisDisplay[];
  /** Rotation from model axes (z = optical axis) to scene axes (y = up). */
  protected toScene = new THREE.Matrix4();
  hexapod!: Hexapod;
  protected jaws: { mesh: THREE.Object3D; closed: THREE.Vector3; open: THREE.Vector3 }[] = [];
  protected lamps: THREE.Mesh[] = [];
  protected glueMaterial = solid(PALETTE.glueWet, { transparent: true, opacity: 0.75, roughness: 0.3 });
  /** The six pose values as drawn. A trace gives one pose per step; the part glides between them. */
  private pose = new Glide(6, SETTLE_SECONDS);
  /** 0 = the gripper holds the part, 1 = it has let go. Slower than a search move: jaws open, then the tool lifts. */
  private letGo = new Glide(1, 0.12);
  private watched: THREE.Vector3[] | null = null;

  constructor() {
    this.group.add(this.part, this.tool);
  }

  protected addHexapod(center: THREE.Vector3, height: number): void {
    this.hexapod = new Hexapod(center, height, 4.2, 3.0);
    this.group.add(this.hexapod.base, this.hexapod.legs);
    this.tool.add(this.hexapod.platform);
  }

  protected addLamp(from: THREE.Vector3, to: THREE.Vector3): void {
    const body = rod(
      from.clone().addScaledVector(new THREE.Vector3().subVectors(from, to).normalize(), 2.2),
      from,
      0.55,
      solid(PALETTE.darkMetal, { metalness: 0.5 }),
    );
    const cone = lightCone(from, to, 1.6, PALETTE.uv);
    this.lamps.push(cone);
    this.group.add(body, cone);
  }

  /** Each pose axis as it is drawn: small errors magnified, big ones compressed. */
  private drawnPose(pose: number[]): number[] {
    return pose.map((value, axis) => {
      const d = this.display[axis];
      return exaggerate(value, d.small, d.largest, d.shown);
    });
  }

  /** Scene transform of the part for a drawn pose. */
  private poseMatrix(drawn: ArrayLike<number>): THREE.Matrix4 {
    // model convention: R = Rz * Ry * Rx, angles in radians after exaggeration
    const rotation = new THREE.Euler(drawn[3], drawn[4], drawn[5], "ZYX");
    const model = new THREE.Matrix4().makeRotationFromEuler(rotation);
    model.setPosition(drawn[0], drawn[1], drawn[2]);
    return this.toScene.clone().multiply(model).multiply(this.toScene.clone().invert());
  }

  /**
   * Show one step of the trace. Lights and glue change at once; the parts set off toward the
   * step's pose and get there over the next frames (see `advance`), or are put there right away
   * with `still`.
   */
  setStep(event: StepEvent, still = false): void {
    const released = event.phase === "release" || event.phase === "verify";
    const pose = this.drawnPose(event.truth?.q_true ?? event.q);
    if (still) {
      this.pose.snap(pose);
      this.letGo.snap([released ? 1 : 0]);
    } else {
      this.pose.aim(pose);
      this.letGo.aim([released ? 1 : 0]);
    }
    this.place();

    const curing = event.phase === "tack" || event.phase === "cure";
    for (const lamp of this.lamps) (lamp.material as THREE.MeshBasicMaterial).opacity = curing ? 0.22 : 0;
    const bonded = curing || released;
    const conversion = released ? 1 : curing ? Number(event.aux?.conversion ?? 0) : 0;
    this.glueMaterial.color.lerpColors(
      new THREE.Color(PALETTE.glueWet),
      new THREE.Color(PALETTE.glueCured),
      conversion,
    );
    this.glueMaterial.emissive.set(curing ? PALETTE.uv : PALETTE.none);
    this.glueMaterial.emissiveIntensity = curing ? 0.45 : 0;
    this.glueMaterial.opacity = bonded ? 0.9 : 0.7;
    this.showLight(event);
  }

  /**
   * How far each step moves what the eye follows (the part and the hexapod's platform), in scene
   * units. Playback gives a step that moves them visibly more time than one that does not.
   */
  travel(events: StepEvent[]): number[] {
    const points = this.watchedPoints();
    let before: THREE.Vector3[] = [];
    return events.map((event) => {
      const matrix = this.poseMatrix(this.drawnPose(event.truth?.q_true ?? event.q));
      const now = points.map((point) => point.clone().applyMatrix4(matrix));
      const moved = before.length ? Math.max(...now.map((point, i) => point.distanceTo(before[i]))) : 0;
      before = now;
      return moved;
    });
  }

  /** Two opposite corners of the part and the centre of the hexapod's platform, as built (pose zero). */
  private watchedPoints(): THREE.Vector3[] {
    if (!this.watched) {
      // measure the part in its own frame, wherever it happens to be drawn right now
      this.part.updateWorldMatrix(true, true);
      const toPart = this.part.matrixWorld.clone().invert();
      const box = new THREE.Box3();
      const corner = new THREE.Vector3();
      this.part.traverse((node) => {
        const geometry = (node as THREE.Mesh).geometry;
        if (!geometry) return;
        geometry.computeBoundingBox();
        const inPart = toPart.clone().multiply(node.matrixWorld);
        for (const x of [geometry.boundingBox!.min.x, geometry.boundingBox!.max.x]) {
          for (const y of [geometry.boundingBox!.min.y, geometry.boundingBox!.max.y]) {
            for (const z of [geometry.boundingBox!.min.z, geometry.boundingBox!.max.z]) {
              box.expandByPoint(corner.set(x, y, z).applyMatrix4(inPart));
            }
          }
        }
      });
      this.watched = [box.min, box.max, this.hexapod.platform.children[0].position.clone()];
    }
    return this.watched;
  }

  /** Move the parts on by `seconds`. Returns true while they are still on their way. */
  advance(seconds: number): boolean {
    const moving = this.pose.advance(seconds);
    const lettingGo = this.letGo.advance(seconds);
    this.place();
    return moving || lettingGo;
  }

  /** True pose [um, mrad] of the part where it is drawn right now, for the true-scale inset. */
  currentPose(): number[] {
    return this.display.map((d, axis) => unexaggerate(this.pose.values[axis], d.small, d.largest, d.shown));
  }

  /** Put every moving thing where the glides say it is. */
  protected place(): void {
    this.poseMatrix(this.pose.values).decompose(this.part.position, this.part.quaternion, this.part.scale);
    // letting go: the jaws open over the first half, then the tool lifts clear over the second
    const letGo = this.letGo.values[0];
    const open = Math.min(1, letGo * 2);
    const rise = Math.max(0, letGo * 2 - 1);
    const lift = 1.6 * rise * rise * (3 - 2 * rise);
    this.tool.position.copy(this.part.position);
    this.tool.position.y += lift;
    this.tool.quaternion.copy(this.part.quaternion);
    for (const jaw of this.jaws) jaw.mesh.position.lerpVectors(jaw.closed, jaw.open, open);
    this.hexapod.follow(this.tool);
  }

  protected abstract showLight(event: StepEvent): void;
}

const RAD = Math.PI / 180;

/** Scenario 1: an eight-fibre array butt-coupled to the edge of a photonic chip. */
export class FiberArrayRig extends Rig {
  readonly camera = { position: [-23, 19, 33] as [number, number, number], target: [4.5, -1.5, 4] as [number, number, number] };
  readonly note = "8 fibres → 8 waveguides. Motion is exaggerated and the search is slowed down; the inset is true scale.";
  readonly microscope: MicroscopeSpec = {
    spotRadius: 5.2,
    targetSize: 5.2,
    targetShape: "ring",
    window: 14,
    spotMoves: 1,
    views: [
      { label: "channel 1", leverX: -444.5, leverY: 0 },
      { label: "channel 8", leverX: 444.5, leverY: 0 },
    ],
  };
  protected readonly display: AxisDisplay[] = [
    // sideways: far out, close to true scale (one scene unit is 100 um)
    { small: 1, largest: 120, shown: 0.95 },
    { small: 1, largest: 50, shown: 0.55 },
    { small: 40, largest: 130, shown: 0.5 },
    // the two tilts are left alone because a milliradian or two is far inside what the joint
    // tolerates (about 95 mrad): on that scale the leftover tilt is, rightly, too small to see
    { small: 95, largest: 95, shown: 2 * RAD },
    { small: 95, largest: 95, shown: 2 * RAD },
    { small: 8, largest: 21, shown: 2 * RAD },
  ];
  private waveguides: THREE.MeshBasicMaterial[] = [];
  private facetSpots: THREE.MeshBasicMaterial[] = [];
  private glue: THREE.Mesh;

  constructor() {
    super();
    const pitch = 1.27; // 127 um between fibres; one scene unit is 100 um
    const xs = Array.from({ length: 8 }, (_, i) => (i - 3.5) * pitch);
    const table = box([44, 0.6, 40], [4, -4.1, 4], solid(PALETTE.table, { roughness: 0.9 }));
    const submount = box([16, 1.5, 24], [0, -3.05, 0], solid(PALETTE.submount));
    const chip = box([14, 2.7, 12], [0, -0.95, -6], solid(PALETTE.chip, { roughness: 0.35, metalness: 0.3 }));
    this.group.add(table, submount, chip);

    for (const x of xs) {
      const material = glow(PALETTE.light, 0.08);
      this.waveguides.push(material);
      this.group.add(box([0.16, 0.03, 9], [x, 0.42, -4.5], material));
      this.group.add(box([0.7, 0.05, 0.9], [x, 0.43, -9.6], solid(PALETTE.pad, { metalness: 0.6 })));
      const spot = glow(PALETTE.light, 0);
      this.facetSpots.push(spot);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.34, 20), spot);
      disc.position.set(x, 0, 0.012);
      this.group.add(disc);
    }

    // the part: glass block with eight fibres in V-grooves
    const glass = solid(PALETTE.glass, { transparent: true, opacity: 0.28, roughness: 0.15 });
    this.part.add(box([12, 3, 8], [0, -0.1, 5], glass));
    const cladding = solid(PALETTE.cladding, { transparent: true, opacity: 0.55 });
    const jacket = solid(PALETTE.fibre, { roughness: 0.7 });
    for (const x of xs) {
      this.part.add(rod(new THREE.Vector3(x, 0, 1), new THREE.Vector3(x, 0, 9), 0.42, cladding));
      this.part.add(rod(new THREE.Vector3(x, 0, 1), new THREE.Vector3(x, 0, 9), 0.07, glow(PALETTE.light)));
      this.part.add(rod(new THREE.Vector3(x, 0, 9), new THREE.Vector3(x * 0.85, 1.8, 19), 0.5, jacket));
    }

    // gripper and hexapod, standing to the side
    const steel = solid(PALETTE.metal, { metalness: 0.6, roughness: 0.35 });
    this.addHexapod(new THREE.Vector3(17, -3.8, 5), 5.2);
    this.tool.add(box([1.2, 3.4, 1.2], [17, 3.3, 5], steel));
    this.tool.add(box([24.6, 0.9, 2.2], [5.3, 4.6, 5], steel));
    for (const side of [-1, 1]) {
      const jaw = box([0.7, 5.2, 2.2], [side * 6.4, 1.9, 5], steel);
      this.tool.add(jaw);
      this.jaws.push({
        mesh: jaw,
        closed: new THREE.Vector3(side * 6.4, 1.9, 5),
        open: new THREE.Vector3(side * 7.3, 1.9, 5),
      });
    }

    // glue between the block and the shelf it is bonded to
    this.glue = box([11, 1, 6.4], [0, -2, 5], this.glueMaterial);
    this.group.add(this.glue);
    this.addLamp(new THREE.Vector3(-11, 6.5, 9), new THREE.Vector3(-3, -2, 5));
    this.addLamp(new THREE.Vector3(-3, 8, 16), new THREE.Vector3(2, -2, 6.5));

    this.labels.push(
      { text: "photonic chip (fixed)", at: new THREE.Vector3(-5, 0.7, -9) },
      { text: "fibre array (being aligned)", at: new THREE.Vector3(-6, 1.7, 8), parent: this.part },
      { text: "hexapod: moves the part in 6 axes", at: new THREE.Vector3(17, -2.6, 10) },
      { text: "glue", at: new THREE.Vector3(-5.6, -2, 8.4) },
      { text: "UV lamps", at: new THREE.Vector3(-12.5, 10.8, 10.5) },
    );
  }

  protected place(): void {
    super.place();
    // the glue fills whatever gap is left between the shelf (y = -2.3) and the block
    const bottom = -1.6 + this.part.position.y;
    const height = Math.max(0.12, bottom + 2.3);
    this.glue.scale.y = height;
    this.glue.position.y = -2.3 + height / 2;
    this.glue.position.x = this.part.position.x;
  }

  protected showLight(event: StepEvent): void {
    event.channels.forEach((power, index) => {
      const level = Math.max(0, Math.min(1, power));
      this.waveguides[index].opacity = 0.08 + 0.92 * level;
      this.facetSpots[index].opacity = 0.15 + 0.85 * level;
    });
  }
}

/** Scenario 2: registering the metasurface die under a grid of light spots. */
export class MetasurfaceRig extends Rig {
  readonly camera = { position: [-21, 26, 39] as [number, number, number], target: [3.5, 4, 0] as [number, number, number] };
  readonly note = "8 × 8 light spots must land on 8 × 8 pixels. Motion is exaggerated and the search is slowed down; the inset is true scale.";
  readonly microscope: MicroscopeSpec = METASURFACE_MICROSCOPE;
  protected readonly display: AxisDisplay[] = [
    // sideways: close to true scale (one scene unit is one 10 um pixel)
    { small: 3, largest: 9, shown: 0.7 },
    { small: 3, largest: 9, shown: 0.7 },
    { small: 15, largest: 75, shown: 0.6 },
    { small: 0.1, largest: 0.55, shown: 2 * RAD },
    { small: 0.1, largest: 0.55, shown: 2 * RAD },
    { small: 0.8, largest: 2, shown: 2 * RAD },
  ];
  private outgoing: THREE.LineSegments;
  private size: number;

  constructor(weights: number[][]) {
    super();
    // model z (the optical axis) points up in the scene
    this.toScene.makeRotationX(-Math.PI / 2);
    const n = weights.length;
    this.size = n;
    const coordinate = (i: number) => i - (n - 1) / 2; // one scene unit is one 10 um pixel
    const largest = Math.max(...weights.flat());

    const table = box([44, 0.6, 40], [4, -4.1, 2], solid(PALETTE.table, { roughness: 0.9 }));
    const housing = box([20, 1.8, 20], [0, -2.9, 0], solid(PALETTE.submount));
    this.group.add(table, housing);

    // the part: die on a small carrier
    this.part.add(box([15, 0.6, 15], [0, -0.9, 0], solid(PALETTE.mountPlate, { metalness: 0.4 })));
    this.part.add(box([11, 0.6, 11], [0, -0.3, 0], solid(PALETTE.chip, { roughness: 0.3, metalness: 0.4 })));
    for (let row = 0; row < n; row++) {
      for (let column = 0; column < n; column++) {
        const level = weights[row][column] / largest;
        const colour = new THREE.Color(PALETTE.pixelOff).lerp(new THREE.Color(PALETTE.blue), 0.15 + 0.85 * level);
        const pixel = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ color: colour }));
        pixel.rotation.x = -Math.PI / 2;
        pixel.position.set(coordinate(column), 0.01, coordinate(row));
        this.part.add(pixel);
      }
    }

    // fixed optics: light arrives from the transmit side and leaves toward the receive side
    const steel = solid(PALETTE.metal, { metalness: 0.6, roughness: 0.35 });
    const source = new THREE.Vector3(-9, 12, 0);
    const sink = new THREE.Vector3(9, 12, 0);
    this.group.add(box([4, 2.2, 6], [-10.2, 13, 0], solid(PALETTE.bracket, { metalness: 0.3 })));
    this.group.add(box([4, 2.2, 6], [10.2, 13, 0], solid(PALETTE.bracket, { metalness: 0.3 })));
    const incoming: number[] = [];
    const leaving: number[] = [];
    const spotMaterial = new THREE.MeshBasicMaterial({
      color: PALETTE.light,
      transparent: true,
      opacity: 0.85,
      depthTest: false,
    });
    for (let row = 0; row < n; row++) {
      for (let column = 0; column < n; column++) {
        const x = coordinate(column);
        const z = coordinate(row);
        const spot = new THREE.Mesh(new THREE.CircleGeometry(0.35, 16), spotMaterial);
        spot.rotation.x = -Math.PI / 2;
        spot.position.set(x, 0.06, z);
        spot.renderOrder = 5;
        this.group.add(spot);
        incoming.push(source.x, source.y, source.z, x, 0.06, z);
        leaving.push(x, 0.06, z, sink.x, sink.y, sink.z);
      }
    }
    const lines = (points: number[], opacity: number) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
      geometry.setAttribute("color", new THREE.Float32BufferAttribute(new Array(points.length).fill(1), 3));
      const material = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      return new THREE.LineSegments(geometry, material);
    };
    const arriving = lines(incoming, 0.16);
    (arriving.material as THREE.LineBasicMaterial).color.set(PALETTE.light);
    this.outgoing = lines(leaving, 0.5);
    this.group.add(arriving, this.outgoing);

    // gripper and hexapod
    this.addHexapod(new THREE.Vector3(18, -3.8, 2), 4.6);
    this.tool.add(box([1.2, 1.6, 1.2], [18, 1.8, 2], steel));
    this.tool.add(box([11.5, 0.7, 2.6], [13.2, -0.9 + 1.2, 2], steel));
    for (const side of [-1, 1]) {
      const jaw = box([3.2, 1.3, 0.6], [8.3, -0.75, side * 7.8], steel);
      const arm = box([0.8, 0.7, 6.4], [9.5, 0.3, side * 4.9], steel);
      this.tool.add(arm, jaw);
      this.jaws.push({
        mesh: jaw,
        closed: new THREE.Vector3(8.3, -0.75, side * 7.8),
        open: new THREE.Vector3(8.3, -0.75, side * 8.7),
      });
    }

    // glue pads under the corners of the carrier
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.group.add(box([2.4, 0.9, 2.4], [sx * 6.1, -1.6, sz * 6.1], this.glueMaterial));
      }
    }
    this.addLamp(new THREE.Vector3(-12, 5, 12), new THREE.Vector3(-6, -1.4, 6));
    this.addLamp(new THREE.Vector3(-13, 5, -10), new THREE.Vector3(-6, -1.4, -6));

    this.labels.push(
      { text: "metasurface die (being aligned)", at: new THREE.Vector3(-5.5, 0.3, 7), parent: this.part },
      { text: "from transmit optics", at: new THREE.Vector3(-10.2, 14.8, 0) },
      { text: "to receive optics", at: new THREE.Vector3(10.2, 14.8, 0) },
      { text: "hexapod", at: new THREE.Vector3(18, -2.6, 7) },
      { text: "glue pads", at: new THREE.Vector3(-7, -1.5, 8.2) },
      { text: "UV lamps", at: new THREE.Vector3(-14, 6.8, 13) },
    );
  }

  protected showLight(event: StepEvent): void {
    // each row of pixels feeds one output channel: colour its outgoing rays by that power
    const colours = this.outgoing.geometry.getAttribute("color") as THREE.BufferAttribute;
    const n = this.size;
    const tint = new THREE.Color();
    for (let row = 0; row < n; row++) {
      const level = Math.max(0, Math.min(1, event.channels[row] ?? 0));
      tint.set(PALETTE.light).multiplyScalar(0.06 + 0.94 * level);
      for (let column = 0; column < n; column++) {
        const vertex = 2 * (row * n + column);
        colours.setXYZ(vertex, tint.r, tint.g, tint.b);
        colours.setXYZ(vertex + 1, tint.r, tint.g, tint.b);
      }
    }
    colours.needsUpdate = true;
  }
}

export function buildRig(scenario: string, trace: Trace): Rig {
  return scenario === "metasurface" ? new MetasurfaceRig(trace.summary.W_ref) : new FiberArrayRig();
}
