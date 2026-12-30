// The detailed look's skin for a car whose look is one picture (models/picturecar.js): what each dot is (paint, window,
// lamp, black part) comes from the picture, then it is lit like every other vehicle here (vehiclepaint.js).
import { VehiclePaint, KIND, KIND_STEP } from './vehiclepaint.js';
import { PICTURE } from '../models/carpaint.js';

const kind = k => (k * KIND_STEP / 255).toFixed(5);
export class PicturePaint extends VehiclePaint {
  constructor(uniforms) { super({ color: '#e8402f' }); this.skin = uniforms; this.picture = true; }
  copy(from) { super.copy(from); this.skin = from.skin; this.picture = true; return this; }
  takeSoil(u) { this.uSoil = this.skin.uSoil = u; }
  customProgramCacheKey() { return 'yr-picture-real'; }
  onBeforeCompile(shader) {
    super.onBeforeCompile(shader); Object.assign(shader.uniforms, this.skin);
    shader.vertexShader = shader.vertexShader.replace('attribute vec4 finish, rest; varying vec4 vFinish; varying vec3 vRest, vEyeTo, vUpOwn;', `${PICTURE.vertexHead} varying vec3 vEyeTo;`)
      .replace(/vFinish = finish; vRest = [^;]*; vUpOwn = normal;/, PICTURE.vertex).replace(/#if defined\(YR_AIR\) \|\| defined\(YR_ANY\)\nif \(finish[\s\S]*?#endif/, '');
    shader.fragmentShader = shader.fragmentShader.replace('varying vec4 vFinish;', 'vec4 vFinish;').replace('float yrGap = 0.0', `${PICTURE.head}\nfloat yrGap = 0.0`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${PICTURE.colour}
vFinish = mix(mix(vec4(0.60, 0.0, 0.0, 0.0), vec4(0.40, 0.0, 1.0, ${kind(KIND.paint)}), step(0.5, cPaint)), vec4(0.06, 0.0, 1.0, 0.0), step(0.5, max(cGlass, cLamp))); vFinish = mix(vFinish, vec4(0.10, 1.0, 0.0, 0.0), step(0.5, cChrome));`)
      .replace('#include <normal_fragment_maps>', PICTURE.flat).replace('#include <opaque_fragment>', 'outgoingLight += cGlow * (1.0 - 0.5 * yrDull);\n#include <opaque_fragment>')
      // a window has the whole sky in it, as the see-through ones have
      .replace('clearcoatRadiance *= (yrKind > 7.5', 'clearcoatRadiance *= (cGlass > 0.5 ? 0.85 : yrKind > 7.5');
  }
}
