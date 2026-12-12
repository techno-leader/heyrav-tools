/* d-frame.js - the D on the About wall, drawn live.

   The wall is a photograph of a room with sun coming through blinds. The D
   hanging on it is drawn here, in one fragment shader, as a real object: a
   slab of black plastic standing off the wall, its face printed with the
   brand master and sealed under a thin clear coat.

   - Its edge is rounded, so the curve of the D catches light.
   - The coat is a thin film: where it reflects the bright room it shows a
     faint shift of colour, the way a sheet of cellophane does.
   - The window's band of sun, already falling across the wall in the
     photograph, falls across the face too, striped by the blinds, and moves
     as the D moves (a raised surface catches the band up and to the left).
   - Its shadow on the wall is soft in proportion to how far each part stands
     off the wall, so a tilt sharpens one side of the shadow and spreads the
     other. The photograph already carries a shadow for the slab as built;
     only the difference is drawn.

   It tilts a few degrees at most: toward the pointer on a desktop, with the
   scroll on a phone, never on its own. With reduced motion it stays at rest.
   Without WebGL the photograph stays as it is.

   One file serves two uses:
   - the site: <script src="d-frame.js" data-mount data-face="face.svg" defer>
               on a page with <figure class="about-frame"><img ...></figure>;
               settings from window.dFrameConfig, set before it loads
   - a tool:   DFrame.create(canvas, { photo, face }) -> Promise of
               { draw(settings, [rx, ry]) }, poses in radians

   Units in the shader are pixels of the 1200 x 1200 photograph: x right,
   y down, z out of the wall toward the viewer. Lengths in the settings are
   in those pixels too (the D is about 520 of them wide). */
(() => {
  const DEF = {
    tilt: 3,            // degrees at most, either way
    follow: 6,          // how fast the slab follows: higher is snappier
    desktop: 'hover',   // hover | scroll | still
    phone: 'scroll',    // scroll | still
    depth: 11,          // thickness of the slab
    standoff: 30,       // face to wall
    bevel: 6,           // radius of the rounded edge
    base: '#000000',    // the slab's own colour, under the print
    ink: 1,             // brightness of the print
    ambient: .4,        // light from the room
    sun: .6,            // the band of sun where it crosses the face
    stripes: 1,         // how strongly the blinds stripe that band
    sheen: 1,           // strength of the coat's reflection
    gloss: 1,           // sharpness of the reflection: low is satin, high is lacquer
    film: .38,          // how much colour the thin film shows
    filmNm: 360,        // film thickness in nanometres: sets which colours
    swirl: 1,           // how unevenly the film was laid
    shadow: 1,          // strength of the change in shadow
    soft: .42,          // penumbra per pixel of standoff
  };

  const VS = 'attribute vec2 a;varying vec2 vUv;void main(){vUv=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}';
  const FS = `precision highp float;
varying vec2 vUv;
uniform sampler2D uPhoto,uFace;
uniform vec2 uPose;
uniform float uPx,uT,uH0,uB,uInk,uAmb,uSun,uStripe,uSheen,uGloss,uFilm,uNm,uSwirl,uShadow,uSoft;
uniform vec3 uBase;

/* the D as photographed: the printed face, and the slab RIM px beyond it */
const vec2 C=vec2(722.5,551.);
const vec3 EYE=vec3(722.5,551.,2600.);
const float X0=463.,Y0=309.,Y1=793.,R=242.;
const vec2 CC=vec2(740.,551.);
const float RIM=5.;
const vec2 S=vec2(10.,28.);               /* shadow offset per 30 px off the wall: sun from up and left */
const vec3 SUN=vec3(-.2177,-.6096,.7623); /* normalize(-S,30) */

float sdBox(vec2 p){vec2 c=vec2((X0+CC.x)*.5,(Y0+Y1)*.5),e=vec2((CC.x-X0)*.5,(Y1-Y0)*.5);vec2 d=abs(p-c)-e;return length(max(d,0.))+min(max(d.x,d.y),0.);}
float sdD(vec2 p){return min(sdBox(p),length(p-CC)-R);}
vec2 gD(vec2 p){return normalize(vec2(sdD(p+vec2(1,0))-sdD(p-vec2(1,0)),sdD(p+vec2(0,1))-sdD(p-vec2(0,1)))+1e-6);}

vec3 rotF(vec3 v,vec2 r){float ca=cos(r.y),sa=sin(r.y),cb=cos(r.x),sb=sin(r.x);
  v=vec3(v.x*ca+v.z*sa,v.y,-v.x*sa+v.z*ca);return vec3(v.x,v.y*cb-v.z*sb,v.y*sb+v.z*cb);}
vec3 rotI(vec3 v,vec2 r){float ca=cos(r.y),sa=sin(r.y),cb=cos(r.x),sb=sin(r.x);
  v=vec3(v.x,v.y*cb+v.z*sb,-v.y*sb+v.z*cb);return vec3(v.x*ca-v.z*sa,v.y,v.x*sa+v.z*ca);}

vec3 lin(vec3 c){return pow(c,vec3(2.2));}
vec3 photo(vec2 p){return lin(texture2D(uPhoto,clamp(p,.5,1199.5)/1200.).rgb);}
float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}

/* the band of sun on the wall plane, as photographed */
float band(vec2 w){float e=w.y-(.602*w.x+204.7);return smoothstep(-7.,7.,e)*(1.-smoothstep(982.,1000.,w.y))*smoothstep(55.,85.,w.x);}
/* the blinds' stripes, read off the lit wall below the D at the same x */
float stripes(float x){return mix(1.,clamp(lum(photo(vec2(x,905.)))/.3239,.55,1.15),uStripe);}

/* how far the middle of the slab stands off the wall at a point, for a pose and a build */
float height(vec2 q,vec2 r,float h0,float t){vec2 d=q-C;return h0-.5*t-d.x*sin(r.y)*cos(r.x)+d.y*sin(r.x);}
float shadowAt(vec2 p,vec2 r,float h0,float t,float soft){
  vec2 q=p-S;
  for(int i=0;i<3;i++){q=p-S*(height(q,r,h0,t)/30.);}
  float h=max(height(q,r,h0,t),0.),w=2.5+soft*h;
  return 1.-smoothstep(-w,w,sdD(q)-RIM);
}

/* the room seen in the coat: the window wall off to the left and a paler wall off to the right,
   both just outside what the face reflects at rest, so the sheen only arrives with a tilt */
vec3 env(vec3 r){
  float v=smoothstep(.7,.15,abs(r.y+.06)),w=.1/uGloss;
  float win=smoothstep(w,0.,abs(r.x+.18))*v,wall=smoothstep(w,0.,abs(r.x-.19))*v;
  return (vec3(1.,.97,.92)*win*1.25+vec3(.92,.95,1.)*wall*.55)*sqrt(uGloss)+vec3(.012);
}
/* thin-film interference: a coat a few hundred nanometres thick, thinner and thicker in slow swirls */
vec3 film(float cosI,vec2 q){
  float d=uNm+uSwirl*(80.*sin(q.x*.011+q.y*.007)+45.*sin(q.y*.019-q.x*.006));
  float ct=sqrt(1.-(1.-cosI*cosI)/1.9);
  return .5+.5*cos(6.2832*2.*1.38*d*ct/vec3(650.,540.,450.));
}
vec3 coat(vec3 n,vec3 dir,vec2 q){
  vec3 v=-dir,r=reflect(dir,n);float c=max(dot(n,v),0.);
  float F=.04+.96*pow(1.-c,5.);
  return uSheen*F*env(r)*mix(vec3(1.),film(c,q),uFilm);
}

void main(){
  vec2 p=vUv*1200.;
  vec3 dir=normalize(vec3(p,0.)-EYE);
  vec3 o=rotI(EYE-vec3(C,0.),uPose),d=rotI(dir,uPose);
  vec2 qf=(o+(-o.z/d.z)*d).xy+C;
  vec2 qb=(o+((-uT-o.z)/d.z)*d).xy+C;
  float sf=sdD(qf)-RIM,sb=sdD(qb)-RIM;

  /* the wall: the photograph, its own D filled from the wall just outside it (only a sliver ever shows) */
  vec3 bg=photo(p);
  float sp=sdD(p)-RIM-1.;
  if(sp<3.){bg=mix(photo(p+gD(p)*(-sp+6.)),bg,smoothstep(0.,3.,sp));}
  float lit=band(p);
  float dsh=shadowAt(p,uPose,uH0,uT,uSoft)-shadowAt(p,vec2(0.),30.,11.,.42);
  bg*=clamp(1.-dsh*uShadow*mix(.25,.6,lit),0.,1.6);

  /* the face: printed art, lit by the room and by the band of sun where it crosses */
  vec3 face=vec3(0.);
  if(sf<uPx){
    float inset=-sf;vec3 nl=vec3(0.,0.,1.);
    if(uB>.5&&inset<uB){float k=min(1.-max(inset,0.)/uB,.94);nl=vec3(gD(qf)*k,sqrt(1.-k*k));}
    vec3 n=rotF(nl,uPose);
    float hf=height(qf,uPose,uH0,uT)+.5*uT;
    vec2 w=qf+S*(hf/30.);
    float sun=band(w)*stripes(w.x)*max(dot(n,SUN),0.)/SUN.z;
    vec2 s=vec2((qf.x-463.)/2.3435+49.8984,(qf.y-309.)/2.3645+2.3125)/vec2(290.,207.);
    vec4 art=texture2D(uFace,s);
    vec3 alb=max(lin(art.rgb)*art.a*uInk,max(uBase,vec3(.0035)));
    face=alb*(uAmb+uSun*sun)+(uBase*.5+.007)*uSun/.6*sun+coat(n,dir,qf);
  }
  /* the edge of the slab, seen when it turns */
  vec3 side=vec3(0.);
  if(sb<uPx&&sf>-uPx){
    vec3 n=rotF(vec3(gD(qb),0.),uPose);
    vec2 w=qb+S*(height(qb,uPose,uH0,uT)/30.);
    float sun=band(w)*max(dot(n,SUN),0.);
    side=max(uBase,vec3(.012))*(.5+1.6*sun)+coat(n,dir,qb)*.8;
  }
  vec3 col=mix(bg,side,clamp(.5-sb/uPx,0.,1.));
  col=mix(col,face,clamp(.5-sf/uPx,0.,1.));
  gl_FragColor=vec4(pow(col,vec3(1./2.2)),1.);
}`;

  const lin = hex => { const n = parseInt((hex || '#000').slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => Math.pow(v / 255, 2.2)); };
  const load = src => typeof src !== 'string' ? (src.complete && src.naturalWidth ? Promise.resolve(src) : new Promise((ok, no) => { src.addEventListener('load', () => ok(src), { once: true }); src.addEventListener('error', no, { once: true }); }))
    : new Promise((ok, no) => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = no; i.src = src; });

  /* the renderer: a GL canvas, the photograph and the face art. The art is rasterised from the vector
     master into 2048 x 1024 (sharper than the screen ever shows it, and a power of two so it can be
     mipmapped: the fine grid stays quiet when small). */
  function create(canvas, { photo, face }) {
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power', preserveDrawingBuffer: true });
    if (!gl) return Promise.reject(new Error('no webgl'));
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return Promise.reject(new Error('link'));
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aLoc = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(aLoc); gl.vertexAttribPointer(aLoc, 2, gl.FLOAT, false, 0, 0);
    const U = {}; ['uPose', 'uPx', 'uT', 'uH0', 'uB', 'uInk', 'uAmb', 'uSun', 'uStripe', 'uSheen', 'uGloss', 'uFilm', 'uNm', 'uSwirl', 'uShadow', 'uSoft', 'uBase', 'uPhoto', 'uFace'].forEach(n => U[n] = gl.getUniformLocation(prog, n));
    gl.uniform1i(U.uPhoto, 0); gl.uniform1i(U.uFace, 1);
    const tex = (unit, src, mip) => {
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      if (mip) gl.generateMipmap(gl.TEXTURE_2D);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    };
    return Promise.all([load(photo), load(face)]).then(([ph, art]) => {
      const c = document.createElement('canvas'); c.width = 2048; c.height = 1024; c.getContext('2d').drawImage(art, 0, 0, c.width, c.height);
      tex(0, ph); tex(1, c, true);
      return {
        gl,
        draw(set, pose) {
          const s = Object.assign({}, DEF, set);
          gl.viewport(0, 0, canvas.width, canvas.height);
          gl.uniform2f(U.uPose, pose[0], pose[1]); gl.uniform1f(U.uPx, 1200 / canvas.width);
          gl.uniform1f(U.uT, s.depth); gl.uniform1f(U.uH0, s.standoff); gl.uniform1f(U.uB, s.bevel);
          gl.uniform1f(U.uInk, s.ink); gl.uniform1f(U.uAmb, s.ambient); gl.uniform1f(U.uSun, s.sun); gl.uniform1f(U.uStripe, s.stripes);
          gl.uniform1f(U.uSheen, s.sheen); gl.uniform1f(U.uGloss, s.gloss); gl.uniform1f(U.uFilm, s.film); gl.uniform1f(U.uNm, s.filmNm);
          gl.uniform1f(U.uSwirl, s.swirl); gl.uniform1f(U.uShadow, s.shadow); gl.uniform1f(U.uSoft, s.soft);
          gl.uniform3fv(U.uBase, lin(s.base));
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        },
      };
    });
  }

  window.DFrame = { DEF, create };

  /* ---------------- the site: mount on the About picture ---------------- */
  const me = document.currentScript;
  if (!me || !me.hasAttribute('data-mount')) return;
  const go = () => {
    const fig = document.querySelector('.about-frame'), img = fig && fig.querySelector('img');
    if (!fig || !img || !window.WebGLRenderingContext) return;
    const cfg = Object.assign({}, DEF, window.dFrameConfig || {});
    const cv = document.createElement('canvas');
    cv.className = 'about-gl'; cv.setAttribute('aria-hidden', 'true');
    const fine = matchMedia('(hover:hover) and (pointer:fine)');
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const MAX = cfg.tilt * Math.PI / 180;
    const mode = () => still.matches ? 'still' : fine.matches ? cfg.desktop : cfg.phone;
    let r = null, pose = [0, 0], goal = [0, 0], raf = 0, last = 0, seen = false;

    function place() {
      const w = img.clientWidth, h = img.clientHeight; if (!w || !h) return;
      const cs = getComputedStyle(img), rad = parseFloat(cs.borderTopLeftRadius) || 0;
      cv.style.left = img.offsetLeft + img.clientLeft + 'px'; cv.style.top = img.offsetTop + img.clientTop + 'px';
      cv.style.width = w + 'px'; cv.style.height = h + 'px';
      cv.style.borderRadius = Math.max(0, rad - img.clientLeft) + 'px';
      cv.style.setProperty('corner-shape', cs.getPropertyValue('corner-shape') || 'round');
      const dpr = Math.min(devicePixelRatio || 1, 2), W = Math.round(w * dpr), H = Math.round(h * dpr);
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      draw();
    }
    function draw() {
      if (!r) return;
      cv.style.filter = getComputedStyle(img).filter; /* a world's filter on the picture (Sunken's water) lands on the D too */
      r.draw(cfg, pose);
    }
    function scrollGoal() {
      const b = fig.getBoundingClientRect(), k = Math.max(-1, Math.min(1, ((b.top + b.height / 2) - innerHeight / 2) / innerHeight * 1.6));
      return [k * MAX * .55, -k * MAX];
    }
    function tick(t) {
      raf = 0;
      const dt = Math.min(.05, (t - last) / 1000 || .016); last = t;
      const m = mode();
      if (m === 'scroll') goal = scrollGoal(); else if (m === 'still') goal = [0, 0];
      const k = 1 - Math.exp(-dt * cfg.follow);
      pose[0] += (goal[0] - pose[0]) * k; pose[1] += (goal[1] - pose[1]) * k;
      draw();
      if (Math.abs(goal[0] - pose[0]) + Math.abs(goal[1] - pose[1]) > 2e-5) raf = requestAnimationFrame(tick);
    }
    function kick() { if (!raf && seen && r) { last = performance.now(); raf = requestAnimationFrame(tick); } }

    fig.addEventListener('pointermove', e => {
      if (mode() !== 'hover' || e.pointerType !== 'mouse') return;
      const b = cv.getBoundingClientRect(), x = (e.clientX - b.left) / b.width - .5, y = (e.clientY - b.top) / b.height - .5;
      goal = [-Math.max(-.5, Math.min(.5, y)) * 2 * MAX, Math.max(-.5, Math.min(.5, x)) * 2 * MAX]; kick();
    });
    fig.addEventListener('pointerleave', () => { if (mode() === 'hover') { goal = [0, 0]; kick(); } });
    addEventListener('scroll', () => { if (mode() === 'scroll') kick(); }, { passive: true });
    still.addEventListener('change', () => { pose = [0, 0]; goal = [0, 0]; draw(); });

    new IntersectionObserver(es => { seen = es[0].isIntersecting; if (seen) { draw(); kick(); } }, { rootMargin: '120px 0px' }).observe(fig);
    new ResizeObserver(place).observe(img);
    new MutationObserver(() => setTimeout(place, 60)).observe(document.documentElement, { attributes: true, attributeFilter: ['data-world', 'data-theme'] });
    cv.addEventListener('webglcontextlost', () => cv.remove());

    create(cv, { photo: img, face: me.dataset.face }).then(x => { r = x; fig.appendChild(cv); place(); kick(); }).catch(() => {});
  };
  document.readyState === 'loading' ? addEventListener('DOMContentLoaded', go) : go();
})();
