// One light for every drawing: over the viewer's left shoulder, so shadows fall away to the upper right and both faces
// toward the viewer stay in their own colour. The light turns with the view, as a draughtsman would redraw it.
// The outline pass renders the scene from here (depth only) and inks what the light can't reach in one flat navy.
import * as THREE from 'three';

const R = new THREE.Vector3(), U = new THREE.Vector3(), B = new THREE.Vector3(), F = new THREE.Vector3(), P = new THREE.Vector3();

// How far behind the lit surface a point must lie to be in shadow. Both depths are off by about their own grain: the
// light's by a texel, the drawing's by a pixel (surfaces are set back by their slope across one, polygonOffset, so ink
// wins over fill). Leave either out and floors shade themselves in stripes, the drawing's worst at a low sharpness.
export const biasFt = (texelFt, pixelFt) => 0.12 + 1.5 * (texelFt + pixelFt);

// light through a gap up to twice `half` ft wide in what stands `over` ft or more above is left out: it reads as a stray mark
export const CHINK = { half: 1, over: 8 };

export function createLight(size) {
  const rt = new THREE.WebGLRenderTarget(size, size, { depthTexture: new THREE.DepthTexture(size, size, THREE.FloatType), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 2);
  const dir = new THREE.Vector3();
  return {
    rt, cam, dir,
    texelFt: 1,
    // aim at `target`, covering what `camera` shows of the levels around it
    aim(camera, target) {
      camera.matrixWorld.extractBasis(R, U, B);
      R.setY(0).normalize();
      F.set(B.x - U.x, 0, B.z - U.z).normalize(); // toward the viewer on the ground, from plan to section
      dir.set(0, 1, 0).addScaledVector(R, -0.42).addScaledVector(F, 0.66).normalize();
      const h = (camera.top - camera.bottom) / camera.zoom, w = (camera.right - camera.left) / camera.zoom;
      // iso foreshortens the ground, so the sheet reaches farther along it than across it
      const reach = Math.hypot(w, h * 1.75) / 2 + 40, far = 2 * reach + 600;
      Object.assign(cam, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far });
      cam.position.copy(target).addScaledVector(dir, far / 2);
      cam.lookAt(target);
      // move in whole texels, so shadow edges hold still while the view pans
      this.texelFt = 2 * reach / size;
      cam.updateMatrixWorld(); P.copy(target).applyQuaternion(cam.quaternion.clone().invert());
      cam.translateX(Math.round(P.x / this.texelFt) * this.texelFt - P.x); cam.translateY(Math.round(P.y / this.texelFt) * this.texelFt - P.y);
      cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    },
  };
}
