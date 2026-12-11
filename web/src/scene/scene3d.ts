// The station view: a 3D picture of the parts, driven step by step from a trace.

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import { h } from "../dom.ts";
import { hexNumber, rgb, SCENE } from "../theme.ts";
import type { StepEvent, Trace } from "../trace.ts";
import { Microscope } from "./microscope.ts";
import { disposeTree, PALETTE } from "./parts.ts";
import { buildRig } from "./rigs.ts";
import type { Rig } from "./rigs.ts";

export interface RenderStats {
  width: number;
  height: number;
  /** Fraction of sampled pixels that differ from the background colour. */
  drawnFraction: number;
}

export class Scene3D {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.5, 400);
  private controls: OrbitControls | null = null;
  private rig: Rig | null = null;
  private rigName = "";
  private container: HTMLElement;
  private labelLayer = h("div", { class: "scene-labels" });
  private labelNodes: HTMLElement[] = [];
  private note = h("div", { class: "overlay" });
  private microscope: Microscope;
  private pending = 0;
  /** True while the parts are still gliding to the pose of the current step. */
  private moving = false;
  private lastFrame = 0;
  /** The next step is the first of a newly loaded run: show it in place, do not glide in from the last run. */
  private fresh = true;
  private observer: ResizeObserver;

  constructor(container: HTMLElement) {
    this.container = container;
    const inset = h("div", { class: "inset", "data-testid": "microscope" });
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true });
      this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      this.renderer.setClearColor(PALETTE.background);
      container.append(this.renderer.domElement);
      this.controls = new OrbitControls(this.camera, this.renderer.domElement);
      this.controls.enablePan = false;
      // the mouse wheel scrolls the page; drag to orbit
      this.controls.enableZoom = false;
      this.controls.maxPolarAngle = Math.PI / 2 - 0.02;
      this.controls.addEventListener("change", () => this.requestFrame());
    } catch {
      // no WebGL (or it is blocked): the dashboard still works without the 3D picture
      container.append(h("div", { class: "loading" }, "3D view needs WebGL, which is not available here."));
    }
    container.append(this.labelLayer, this.note, inset);
    this.microscope = new Microscope(inset);

    this.scene.add(new THREE.HemisphereLight(hexNumber(SCENE.skyLight), hexNumber(SCENE.groundLight), 1.15));
    const key = new THREE.DirectionalLight(hexNumber(SCENE.keyLight), 1.6);
    key.position.set(-12, 22, 14);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(hexNumber(SCENE.fillLight), 0.5);
    fill.position.set(16, 8, -10);
    this.scene.add(fill);

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
  }

  get available(): boolean {
    return this.renderer !== null;
  }

  setScenario(name: string, trace: Trace): void {
    const key = `${name}:${trace.header.n_channels}`;
    if (key !== this.rigName || name === "metasurface") {
      if (this.rig) {
        this.scene.remove(this.rig.group);
        disposeTree(this.rig.group);
      }
      const keepView = key === this.rigName;
      this.rig = buildRig(name, trace);
      this.rigName = key;
      this.scene.add(this.rig.group);
      if (!keepView) {
        this.camera.position.set(...this.rig.camera.position);
        this.controls?.target.set(...this.rig.camera.target);
        this.controls?.update();
        this.camera.lookAt(...this.rig.camera.target);
      }
      this.note.textContent = this.rig.note;
      this.microscope.setSpec(this.rig.microscope);
      for (const node of this.labelNodes) node.remove();
      this.labelNodes = this.rig.labels.map((label) => {
        const node = h("span", { class: "scene-label" }, label.text);
        this.labelLayer.append(node);
        return node;
      });
    }
    this.fresh = true;
    this.requestFrame();
  }

  /** How far each step of a run moves things in this view [scene units]. Call after setScenario. */
  travel(trace: Trace): number[] {
    return this.rig ? this.rig.travel(trace.events) : [];
  }

  /** Show a step: the parts glide to its pose over the next few frames. */
  setStep(event: StepEvent): void {
    if (!this.rig) return;
    const still = this.fresh || matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.fresh = false;
    this.rig.setStep(event, still);
    this.microscope.setPose(this.rig.currentPose());
    if (!this.moving) this.lastFrame = performance.now();
    this.moving = !still;
    this.requestFrame();
  }

  /** Render now and report how much of the picture is not background (for automated checks). */
  renderStats(): RenderStats {
    if (!this.renderer) return { width: 0, height: 0, drawnFraction: 0 };
    this.draw();
    const gl = this.renderer.getContext();
    const width = gl.drawingBufferWidth;
    const height = gl.drawingBufferHeight;
    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    const background = rgb(SCENE.background);
    let drawn = 0;
    let sampled = 0;
    for (let offset = 0; offset < pixels.length; offset += 4 * 7) {
      sampled++;
      const difference =
        Math.abs(pixels[offset] - background[0]) +
        Math.abs(pixels[offset + 1] - background[1]) +
        Math.abs(pixels[offset + 2] - background[2]);
      if (difference > 24) drawn++;
    }
    return { width, height, drawnFraction: sampled ? drawn / sampled : 0 };
  }

  dispose(): void {
    cancelAnimationFrame(this.pending);
    this.observer.disconnect();
    this.controls?.dispose();
    if (this.rig) disposeTree(this.rig.group);
    this.renderer?.dispose();
  }

  private requestFrame(): void {
    if (this.pending) return;
    this.pending = requestAnimationFrame((now) => {
      this.pending = 0;
      this.frame(now);
    });
  }

  /** One animation frame: move the parts on toward the current step, then draw. */
  private frame(now: number): void {
    const rig = this.rig;
    if (rig && this.moving) {
      // (a frame can be stamped slightly before setStep read the clock: that is no time, not negative time)
      this.moving = rig.advance(Math.max(0, now - this.lastFrame) / 1000);
      this.lastFrame = now;
      // the inset shows the same moment at true scale (it works without WebGL too)
      this.microscope.setPose(rig.currentPose());
      if (this.moving) this.requestFrame();
    }
    this.draw();
  }

  private draw(): void {
    if (!this.renderer) return;
    this.renderer.render(this.scene, this.camera);
    this.placeLabels();
  }

  private placeLabels(): void {
    const rig = this.rig;
    if (!rig) return;
    const box = this.container.getBoundingClientRect();
    const point = new THREE.Vector3();
    rig.labels.forEach((label, index) => {
      point.copy(label.at);
      if (label.parent) label.parent.localToWorld(point);
      point.project(this.camera);
      const node = this.labelNodes[index];
      const visible = point.z < 1 && Math.abs(point.x) < 1 && Math.abs(point.y) < 1;
      node.style.display = visible ? "" : "none";
      // keep the whole label inside the view: near an edge it slides in rather than being cut off
      const half = Math.min(node.offsetWidth / 2, box.width / 2);
      const x = ((point.x + 1) / 2) * box.width;
      node.style.left = `${Math.min(Math.max(x, half), box.width - half)}px`;
      node.style.top = `${((1 - point.y) / 2) * box.height}px`;
    });
  }

  private resize(): void {
    const box = this.container.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return;
    this.camera.aspect = box.width / box.height;
    // keep the whole station in view on narrow screens
    this.camera.fov = box.width / box.height < 1.2 ? 44 : 32;
    this.camera.updateProjectionMatrix();
    this.renderer?.setSize(box.width, box.height, false);
    this.draw();
  }
}
