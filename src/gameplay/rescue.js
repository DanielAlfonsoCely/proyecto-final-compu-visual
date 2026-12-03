// Burbuja de rescate: atrapa al kart que se cayó de la pista y lo lleva flotando al último punto seguro.
// La física (kart.rescue) maneja el movimiento; aquí solo se dibuja: burbuja facetada con anillo que gira,
// aparece con rebote, tiembla en el vuelo y revienta. Después el kart parpadea mientras es inmune.
import * as THREE from 'three';

const TINT = { snow: 0xbfe8ff, jungle: 0xa8f5b8, volcano: 0xffb878, desert: 0x9ff5ec };
const easeOutBack = (x) => 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2;

export function createRescueBubbles(scene, theme, racers) {
  const tint = TINT[theme] ?? 0xbfe8ff;
  const shellGeo = new THREE.IcosahedronGeometry(2.3, 1);
  const shellMat = new THREE.MeshStandardMaterial({
    color: tint, emissive: tint, emissiveIntensity: 0.35, transparent: true, opacity: 0.32,
    roughness: 0.15, metalness: 0.1, flatShading: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const edgeGeo = new THREE.EdgesGeometry(shellGeo);
  const edgeMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false });
  const ringGeo = new THREE.TorusGeometry(2.55, 0.07, 6, 40);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, toneMapped: false });

  const items = racers.map((r) => {
    const group = new THREE.Group();
    group.position.y = 0.9;
    const shell = new THREE.Mesh(shellGeo, shellMat);
    shell.renderOrder = 7;
    const edges = new THREE.LineSegments(edgeGeo, edgeMat);
    edges.renderOrder = 8;
    const ringA = new THREE.Mesh(ringGeo, ringMat);
    const ringB = new THREE.Mesh(ringGeo, ringMat);
    ringA.rotation.x = Math.PI / 2;
    ringB.rotation.set(Math.PI / 2, 0.9, 0);
    group.add(shell, edges, ringA, ringB);
    group.visible = false;
    r.kart.object3D.add(group);
    return { r, group, ringA, ringB, blinking: false };
  });

  function update(dt, time) {
    for (const it of items) {
      const k = it.r.kart;
      const res = k.rescue;
      let s = 0;
      if (res?.active) {
        if (res.phase === 'catch') s = easeOutBack(Math.min(1, res.u));
        else if (res.phase === 'fly') s = 1 + Math.sin(time * 9) * 0.04;
        else if (res.phase === 'drop') s = res.u < 0.3 ? 1 + res.u * 1.2 : 0; // se infla y revienta
      }
      it.group.visible = s > 0.01;
      if (it.group.visible) {
        it.group.scale.setScalar(s);
        it.ringA.rotation.z = time * 2.2;
        it.ringB.rotation.z = -time * 1.6;
        it.group.rotation.y = time * 0.6;
      }
      // parpadeo durante la inmunidad tras el rescate
      const blink = !res?.active && k.graceTimer > 0;
      if (blink) {
        k.model.group.visible = Math.floor(time * 14) % 2 === 0;
        it.blinking = true;
      } else if (it.blinking) {
        k.model.group.visible = true;
        it.blinking = false;
      }
    }
  }

  return {
    update,
    dispose() {
      for (const it of items) it.group.removeFromParent();
      shellGeo.dispose(); shellMat.dispose(); edgeGeo.dispose(); edgeMat.dispose(); ringGeo.dispose(); ringMat.dispose();
    },
  };
}
