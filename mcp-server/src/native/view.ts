/** Camera views and screenshots. */
import { writeFile } from "node:fs/promises";

import { checkOutput } from "../files.js";

import { ExchangeTools } from "./exchange.js";
import { delay, MM, toMeters } from "./math.js";
import { BUSY_GUARD } from "./snippets.js";
import { CameraInfo, Screenshot, Vec3, ViewName } from "./types.js";

export const SCREENSHOT_TIMEOUT_MS = 15_000;

/** Longest side of a returned screenshot, in pixels. */
export const SCREENSHOT_MAX_SIDE = 1568;

// Arguments of viewport.navigateToOrientation, checked live on 26.1.3.
export const VIEW_ORIENTATIONS: Record<Exclude<ViewName, "isometric">, number> = {
  right: 0,
  back: 1,
  top: 2,
  left: 3,
  front: 4,
  bottom: 5,
};

export class ViewTools extends ExchangeTools {
  /**
   * PNG of the first 3D viewport (not the whole window), scaled so that its longest side is
   * at most SCREENSHOT_MAX_SIDE pixels. Optionally also written to `path`.
   */
  screenshot(path?: string, overwrite = false): Promise<Screenshot & { path?: string }> {
    return this.enqueue(async () => {
      const output = path === undefined ? undefined : await checkOutput(path, [".png"], overwrite);
      const client = this.client;
      const area = await this.call<{ x: number; y: number; width: number; height: number; dpr: number }>(
        `async function () {
          if (document.hidden) {
            throw new Error('The Plasticity window is covered or minimized; bring it into view and retry');
          }
          const element = document.querySelector('plasticity-viewport');
          if (!element) throw new Error('Plasticity viewport element was not found');
          for (const viewport of this.viewports) viewport.setNeedsRender();
          // Wait until the window has really drawn a few frames after the request, instead of a
          // fixed pause that a heavy scene or a slow machine can outrun (capped at 2 s).
          await new Promise((resolve) => {
            let frames = 0;
            const tick = () => (++frames >= 3 ? resolve() : requestAnimationFrame(tick));
            requestAnimationFrame(tick);
            setTimeout(resolve, 2000);
          });
          const r = element.getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width, height: r.height, dpr: window.devicePixelRatio };
        }`,
      );
      await delay(50); // the compositor presents the last drawn frame
      const scale = Math.min(1, SCREENSHOT_MAX_SIDE / (Math.max(area.width, area.height) * area.dpr));
      const shot = await client!
        .send<{ data: string }>(
          "Page.captureScreenshot",
          {
            format: "png",
            clip: { x: area.x, y: area.y, width: area.width, height: area.height, scale },
          },
          SCREENSHOT_TIMEOUT_MS,
        )
        .catch((err: Error) => {
          throw new Error(
            `Could not capture the viewport (${err.message}). Make sure the Plasticity window is visible.`,
          );
        });
      const png = Buffer.from(shot.data, "base64");
      if (png.length < 24 || png.toString("ascii", 1, 4) !== "PNG") {
        throw new Error("Plasticity returned an invalid screenshot");
      }
      if (output !== undefined) await writeFile(output, png);
      return { png, width: png.readUInt32BE(16), height: png.readUInt32BE(20), path: output };
    });
  }

  /**
   * Switch the first viewport's X-ray drawing on or off (the window's X-ray toggle, Alt+Z).
   * Not an undo step and does not mark the document changed, but a saved .plasticity file keeps
   * the state: opening it brings it back, and the startup document (new_document) is in X-ray.
   * Reports the state and whether it changed.
   */
  setXray(on: boolean): Promise<{ xray: boolean; changed: boolean }> {
    return this.enqueue(() =>
      this.call<{ xray: boolean; changed: boolean }>(
        `function (on) {
          const viewport = Array.from(this.viewports)[0];
          if (!viewport) throw new Error('Plasticity viewport is unavailable');
          const before = Boolean(viewport.isXRay);
          if (before !== on) viewport.toggleXRay();
          const after = Boolean(viewport.isXRay);
          if (after !== on) throw new Error('Plasticity did not switch X-ray ' + (on ? 'on' : 'off'));
          for (const v of this.viewports) v.setNeedsRender();
          return { xray: after, changed: before !== after };
        }`,
        [],
        [on],
      ),
    );
  }

  /**
   * Point the first viewport's camera at a standard view, or — with a direction instead of a
   * name — look at the model from that side (the vector from the model towards the camera),
   * shaded like the isometric view. `fit` also frames every body, or only the bodies `ids`.
   * `place` frames a place instead of bodies: the point is at the middle of the viewport, whose
   * shorter side shows twice `halfMm`. Not an undo step.
   */
  setView(
    view: ViewName | Vec3,
    fit = true,
    ids?: number[],
    place?: { atMm: Vec3; halfMm: number },
  ): Promise<CameraInfo> {
    const custom = Array.isArray(view);
    // The camera keeps Z up, so it cannot look straight along Z: that is what top / bottom are.
    if (custom && Math.hypot(view[0], view[1]) < 1e-6 * Math.hypot(...view)) {
      return Promise.reject(new Error("A direction along Z has no upright view; use the view top or bottom"));
    }
    const name = custom ? "custom" : view;
    const from = custom ? view : view === "isometric" ? [1, -1, 1] : null;
    return this.enqueue(async () => {
      const info = await this.call<Omit<CameraInfo, "view">>(
        `async function (args) {
          ${BUSY_GUARD}
          // Camera navigation is animated frame by frame, and a hidden window draws no frames.
          if (document.hidden) {
            throw new Error('The Plasticity window is covered or minimized; bring it into view and retry');
          }
          const viewport = Array.from(this.viewports)[0];
          if (!viewport) throw new Error('Plasticity viewport is unavailable');
          const camera = viewport.camera;
          const controls = viewport.orbitControls;
          // What to frame is settled before the camera moves, so a wrong id changes nothing.
          const min = [Infinity, Infinity, Infinity];
          const max = [-Infinity, -Infinity, -Infinity];
          if (args.fit && !args.place) {
            const wanted = args.ids ? new Set(args.ids) : null;
            const found = new Set();
            for (const [versionId, item] of this.geo.geometryModel) {
              const id = this.db.lookupStableId(versionId);
              if (!Number.isInteger(id) || (wanted && !wanted.has(id))) continue;
              found.add(id);
              let box = null;
              try { box = item.model?.FindBox?.() ?? null; } catch {}
              if (!box) continue;
              ['x', 'y', 'z'].forEach((k, i) => {
                min[i] = Math.min(min[i], box.min[k]);
                max[i] = Math.max(max[i], box.max[k]);
              });
            }
            const missing = (args.ids ?? []).filter((id) => !found.has(id));
            if (missing.length > 0) throw new Error('Unknown body id: ' + missing.join(', '));
          }
          // Navigation is animated and its promise resolves early: wait until the camera rests.
          const settle = async () => {
            let last = null;
            for (let i = 0; i < 100; i += 1) {
              await new Promise((resolve) => setTimeout(resolve, 50));
              const pose = [...camera.quaternion.toArray(), ...camera.position.toArray()];
              if (last && pose.every((v, j) => Math.abs(v - last[j]) < 1e-9)) return;
              last = pose;
            }
          };
          if (args.from) {
            const probe = camera.clone();
            probe.position.copy(camera.target).add(probe.position.clone().set(...args.from));
            probe.lookAt(camera.target);
            controls.setQuaternion(probe.quaternion);
            // A previous front/top/... view leaves the viewport "aligned" (view label, X-ray,
            // construction plane); setting the quaternion directly does not end that state.
            if (viewport.isAlignedView) viewport.transitionFromAlignedView();
          } else {
            await viewport.navigateToOrientation(args.orientation);
          }
          await settle();
          if (args.from) {
            // A hand orbiting the viewport during the turn leaves the camera somewhere else.
            const wanted = camera.position.clone().set(...args.from).normalize();
            const reached = camera.position.clone().sub(camera.target).normalize();
            if (wanted.dot(reached) < 0.9999) {
              throw new Error(
                'The camera did not reach the asked direction: it looks from [' +
                reached.toArray().map((n) => Math.round(n * 1000) / 1000).join(', ') +
                ']. Was the viewport moved by hand during the call? Retry'
              );
            }
          }
          if (args.fit || args.place) {
            if (args.place || Number.isFinite(min[0])) {
              const center = camera.target.clone()
                .fromArray(args.place ? args.place.at : min.map((v, i) => (v + max[i]) / 2));
              const radius = args.place
                ? args.place.half
                : Math.max(1e-6, Math.hypot(...max.map((v, i) => v - min[i])) / 2);
              const halfV = camera.perspective.fov * Math.PI / 360;
              const halfH = Math.atan(Math.tan(halfV) * camera.aspect);
              const limiting = Math.min(halfV, halfH);
              // Bodies are framed as a sphere with some air; a place is measured in its own plane.
              const distance = !(limiting > 0) ? radius * 3
                : args.place ? radius / Math.tan(limiting) : radius / Math.sin(limiting) * 1.4;
              controls.target.copy(center);
              controls.targetEnd.copy(center);
              controls.focalOffset.set(0, 0, 0);
              controls.focalOffsetEnd.set(0, 0, 0);
              controls.radius = controls.radiusEnd = distance;
              const width = camera.orthographic.right - camera.orthographic.left;
              const height = camera.orthographic.top - camera.orthographic.bottom;
              const zoom = Math.min(width, height) / (radius * 2 * (args.place ? 1 : 1.4));
              controls.zoom = controls.zoomEnd = zoom;
              camera.zoom = zoom;
              controls.setNeedsUpdate();
              controls.update(1 / 60);
              camera.updateProjectionMatrix();
            }
          }
          viewport.setNeedsRender();
          const round = (n) => Math.round(n * 1e6) / 1e6 + 0;
          const direction = camera.position.clone().sub(camera.target).normalize();
          return {
            direction: direction.toArray().map(round),
            targetMm: camera.target.toArray().map((n) => round(n * 1000)),
            mode: String(camera.mode),
            aligned: Boolean(viewport.isAlignedView),
          };
        }`,
        [],
        [{
          from,
          fit,
          ids: ids ?? null,
          place: place ? { at: toMeters(place.atMm), half: place.halfMm * MM } : null,
          orientation: VIEW_ORIENTATIONS[name as Exclude<ViewName, "isometric">] ?? null,
        }],
      );
      return { view: name, ...info };
    });
  }
}
