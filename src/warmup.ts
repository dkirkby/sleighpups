import * as THREE from 'three';

/** A layer nothing else uses, for drawing a few things at a time. */
const LAYER = 9, BATCH = 24;

/**
 * Draws everything in the scene once, a few things at a time, into a corner a few pixels wide. A graphics chip only finishes
 * preparing a program, a texture or a shape the first time it is drawn, and on a phone that can stop the game for seconds. So
 * it is all done here, behind the loading screen, whether or not it can be seen from the start line. `skip` leaves things out.
 */
export async function warmUp(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, target: THREE.WebGLRenderTarget | null, skip: (o: THREE.Object3D) => boolean) {
  const things: THREE.Object3D[] = [], undo: (() => void)[] = [], seen = camera.layers.mask;
  const visit = (o: THREE.Object3D) => {
    if (skip(o)) return;
    const { visible, frustumCulled } = o, mask = o.layers.mask; undo.push(() => { o.visible = visible; o.frustumCulled = frustumCulled; o.layers.mask = mask; });
    o.visible = true; o.frustumCulled = false;
    if ((o as THREE.Light).isLight) o.layers.enable(LAYER); // the number of lights is part of every program
    else if ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite) things.push(o);
    o.children.forEach(visit);
  };
  visit(scene);
  const gl = renderer.getContext(), corner = target ?? { scissor: new THREE.Vector4(), scissorTest: false }, was = corner.scissor.clone(), test = corner.scissorTest;
  if (target) { target.scissor.set(0, 0, 4, 4); target.scissorTest = true; } else { renderer.setScissor(0, 0, 4, 4); renderer.setScissorTest(true); }
  try {
    camera.layers.set(LAYER); renderer.setRenderTarget(target);
    for (let i = 0; i < things.length && !gl.isContextLost(); i += BATCH) {
      const some = things.slice(i, i + BATCH); some.forEach((o) => o.layers.set(LAYER)); renderer.render(scene, camera); gl.finish(); some.forEach((o) => o.layers.set(0));
      await new Promise((ok) => setTimeout(ok, 0)); // let the page breathe, so that nobody thinks it has hung
    }
  } finally {
    undo.forEach((f) => f()); camera.layers.mask = seen; renderer.setRenderTarget(null);
    if (target) { target.scissor.copy(was); target.scissorTest = test; } else renderer.setScissorTest(false);
  }
}
