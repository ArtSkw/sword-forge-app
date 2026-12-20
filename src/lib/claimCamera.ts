import type * as THREE from 'three';

// The live camera while Claim looks through a keepsake's shot. Claim sets poses and flights; Scene.tsx applies the
// current pose every frame (orbit controls off) and hands the camera back where it found it.
// No runtime three here: Claim's dialog loads with the page, three with the scene (poses come from keepsakeRenderer).
//
// A pose is a camera (position, orientation, fov) and the rectangle of the screen its frame fills: the projection is
// offset so that exactly the keepsake's frame lands in that rectangle, and the rest of the screen shows the scene
// around it, as through a viewfinder.

export type ScreenRect = { x: number; y: number; w: number; h: number };

export type ClaimPose = {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  fov: number;
  rect: ScreenRect;
  /** The point the camera looks at. With it, a flight keeps the sword in view (see between). */
  target?: THREE.Vector3;
};

/** `m0`/`m1`: the keepsake light's share at the flight's start and end (see lightMix). */
type Flight = { from: ClaimPose | null; to: ClaimPose; t0: number; ms: number; done: () => void; m0: number; m1: number; cut: (() => void) | null };

/**
 * Between two shots that stand the sword opposite ways up, the camera does not roll over (the sword would lie across
 * the frame halfway): the live picture dips out, the pose is cut in the dark, and it comes back in the new one.
 * Milliseconds from the flight's first frame: dark from `out` to `back` at the earliest, the cut at `at`, whole again
 * `rise` later. The picture's dip is its caller's (flyTo's onCut), and runs its own length whatever the flight's.
 */
export const CLAIM_CUT = { out: 160, at: 200, back: 240, rise: 300 };

/** CSS cubic-bezier(x1, y1, x2, y2) as a function of time, so a flight keeps step with the DOM that frames it. */
function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t;
  const slope = (a: number, b: number, t: number) => 3 * a * (1 - t) * (1 - t) + 6 * (b - a) * t * (1 - t) + 3 * (1 - b) * t * t;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i++) {
      const d = slope(x1, x2, t);
      if (Math.abs(d) < 1e-6) break;
      t -= (at(x1, x2, t) - x) / d;
    }
    return at(y1, y2, Math.min(1, Math.max(0, t)));
  };
}
const easeIo = cubicBezier(0.65, 0, 0.35, 1); // --ease-io in forge.css

let active = false;
let returning = false;
let session = 0;
type HomePose = ClaimPose & { target: THREE.Vector3 };
let home: HomePose | null = null;
let pose: ClaimPose | null = null;
let flight: Flight | null = null;
/** The view to hand back, once Claim lets go: Scene puts the camera there on its next frame. */
let released: HomePose | null = null;
/** How much of the light is the keepsake's rather than the forge's: it follows the flights away from home and back. */
let mix = 0;

const copyPose = (p: ClaimPose): ClaimPose => ({ position: p.position.clone(), quaternion: p.quaternion.clone(), fov: p.fov, rect: { ...p.rect }, target: p.target?.clone() });

/**
 * A pose between two. With both targets known the camera flies about the point it looks at: the target slides,
 * the distance changes by a constant ratio per step and the camera keeps looking at the target, so the sword
 * never leaves the frame mid-flight (a straight line between the two positions swings it out and back in).
 */
function between(a: ClaimPose, b: ClaimPose, k: number): ClaimPose {
  const r = (p: keyof ScreenRect) => a.rect[p] + (b.rect[p] - a.rect[p]) * k;
  const quaternion = a.quaternion.clone().slerp(b.quaternion, k);
  const out: ClaimPose = { position: a.position.clone().lerp(b.position, k), quaternion, fov: a.fov + (b.fov - a.fov) * k, rect: { x: r('x'), y: r('y'), w: r('w'), h: r('h') } };
  if (a.target && b.target) {
    const da = a.position.distanceTo(a.target), db = b.position.distanceTo(b.target);
    const target = a.target.clone().lerp(b.target, k);
    const dist = da > 1e-6 && db > 1e-6 ? da * Math.pow(db / da, k) : da + (db - da) * k;
    // The camera looks down its -z: it sits `dist` behind the target along its own +z.
    out.position = target.clone().set(0, 0, 1).applyQuaternion(quaternion).multiplyScalar(dist).add(target);
    out.target = target;
  }
  return out;
}

/** Whether two poses hold the camera more than a quarter turn apart about its own axis. */
function rolledOver(a: ClaimPose, b: ClaimPose) {
  const up = (p: ClaimPose) => p.position.clone().set(0, 1, 0).applyQuaternion(p.quaternion);
  return up(a).dot(up(b)) < 0;
}

function settle() {
  const f = flight;
  flight = null;
  f?.done();
}

export const claimCamera = {
  /** Claim takes the camera. Scene records the view to return to on its next frame (kept if Claim reopens mid-return). */
  begin() {
    session++;
    if (!active) {
      // Reopened before Scene took the camera back: the view it was to return to is still the view to return to.
      home = released;
      pose = released && copyPose(released);
      released = null;
      mix = 0;
    }
    active = true;
    returning = false;
    settle();
  },
  isActive: () => active,
  isReturning: () => returning,
  /** Set by Scene on the first frame: the view to return to. */
  setHome(h: HomePose) {
    home = h;
    if (!pose) pose = copyPose(h);
  },
  getHome: () => home,
  /** Glides to a pose over `ms` (0: at once). Resolves when it arrives or another move takes over. */
  flyTo(to: ClaimPose, ms: number, light = 1, onCut?: () => void): Promise<void> {
    settle();
    if (ms <= 0) {
      pose = to;
      mix = light;
      return Promise.resolve();
    }
    // Only from one shot to another: the flights from and to the forge's own view always glide.
    // `onCut` is called on the flight's first frame if it is one of these, for the caller to dip the picture.
    const cut = !!pose && mix === 1 && light === 1 && rolledOver(pose, to) ? onCut ?? (() => {}) : null;
    return new Promise((done) => { flight = { from: null, to, t0: -1, ms, done, m0: mix, m1: light, cut }; });
  },
  /** Back to the view Claim found; then the orbit controls have the camera again. */
  async goHome(ms: number) {
    const mine = session;
    const h = home;
    returning = true;
    if (h) await claimCamera.flyTo(h, ms, 0);
    if (mine !== session) return; // Claim reopened during the return
    mix = 0;
    active = false;
    returning = false;
    pose = null;
    home = null;
    // A cut (ms 0) lands here before any frame has shown it, so the view is handed over explicitly.
    released = h;
  },
  /** Scene, on the frame Claim lets go: the view to put the camera back at (once). */
  takeRelease(): HomePose | null {
    const r = released;
    released = null;
    return r;
  },
  /**
   * The keepsake light's share of the live light (0: the forge's own, 1: the keepsake's). It moves with the camera:
   * up as Claim flies away from the view it found, down as it flies back, so the light never jumps at either end.
   */
  lightMix: () => (active ? mix : 0),
  /**
   * On a flight between the forge's view and a shot, the shot's end of it (where it lands flying out, where it set off
   * flying back): the keepsake's light is set for that view and holds still while the camera moves through it, as a
   * room does. Null otherwise: the light follows the live camera.
   */
  lightView(): ClaimPose | null {
    const f = active ? flight : null;
    if (!f || f.m0 === f.m1) return null;
    return f.m1 > f.m0 ? f.to : f.from;
  },
  /** The pose for this frame (Scene calls this once per frame while active). */
  frame(now: number): ClaimPose | null {
    if (!active) return null;
    const f = flight;
    if (f) {
      if (!f.from) {
        if (!pose) return null; // waits for Scene to record home
        f.from = pose;
        f.t0 = now;
        f.m0 = mix;
        f.cut?.();
      }
      const k = Math.min(1, (now - f.t0) / f.ms), e = easeIo(k);
      pose = f.cut ? (now - f.t0 < CLAIM_CUT.at ? f.from : f.to) : between(f.from, f.to, e);
      mix = f.m0 + (f.m1 - f.m0) * e;
      if (k >= 1) {
        pose = f.to;
        mix = f.m1;
        settle();
      }
    }
    return pose;
  },
};
