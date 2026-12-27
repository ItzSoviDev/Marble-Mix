import * as THREE from 'three';
import type { CrtScreenController } from './proceduralTextures';

export interface DioramaMaterialKit {
  walnutMat: THREE.MeshStandardMaterial;
  brushedMetalMat: THREE.MeshStandardMaterial;
  darkMetalMat: THREE.MeshStandardMaterial;
  brassMat: THREE.MeshStandardMaterial;
  acousticMeshMat: THREE.MeshStandardMaterial;
  corkMat: THREE.MeshStandardMaterial;
  contactAoMat: THREE.MeshBasicMaterial;
  boxDropShadowMat: THREE.MeshBasicMaterial;
  trackShadowMat: THREE.MeshBasicMaterial;
  chromeMat: THREE.MeshStandardMaterial;
  crtBackdropTex: THREE.CanvasTexture;
  terrariumBackdropTex: THREE.CanvasTexture;
  warmWashMat: THREE.MeshBasicMaterial;
  coolWashMat: THREE.MeshBasicMaterial;
  glassPaneMat: THREE.MeshBasicMaterial;
  foliageBumpTex: THREE.CanvasTexture;
}

export interface DioramaBuildResult {
  group: THREE.Group;
  geos: THREE.BufferGeometry[];
  mats: THREE.Material[];
}

function createTracker() {
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };
  return { geos, mats, trackGeo, trackMat };
}

function addContactAo(
  parent: THREE.Group,
  kit: DioramaMaterialKit,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  width: number,
  height: number,
  x = 0,
  y = 0,
  z = 0.018
) {
  const plane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(width, height)), kit.contactAoMat);
  plane.position.set(x, y, z);
  plane.renderOrder = 0;
  parent.add(plane);
}

function addDirectionalBoxShadow(
  parent: THREE.Group,
  kit: DioramaMaterialKit,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  width: number,
  height: number,
  offsetX = 0.24,
  offsetY = -0.32,
  z = 0.012
) {
  const shadow = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(width, height)),
    kit.boxDropShadowMat
  );
  shadow.position.set(offsetX, offsetY, z);
  shadow.renderOrder = 0;
  parent.add(shadow);
}

function addFrameCornerScrews(
  parent: THREE.Group,
  kit: DioramaMaterialKit,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  halfW: number,
  halfH: number,
  z: number
) {
  const screwGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.028, 10));
  screwGeo.rotateX(Math.PI / 2);
  const coords: [number, number][] = [
    [-halfW, halfH],
    [halfW, halfH],
    [-halfW, -halfH],
    [halfW, -halfH],
  ];
  for (const [sx, sy] of coords) {
    const screw = new THREE.Mesh(screwGeo, kit.brassMat);
    screw.position.set(sx, sy, z);
    parent.add(screw);
  }
}

/**
 * Recessed lighted shadowbox housing a vintage CRT workstation, mechanical keyboard,
 * cantilevered oiled-walnut shelf, steel L-brackets, and subtle studio desk details.
 */
export function createComputerAlcove(
  crtController: CrtScreenController,
  kit: DioramaMaterialKit
): DioramaBuildResult {
  const { geos, mats, trackGeo, trackMat } = createTracker();
  const group = new THREE.Group();

  const innerWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: kit.crtBackdropTex,
      roughness: 0.92,
      metalness: 0.03,
      emissive: 0x261c12,
      emissiveIntensity: 0.08,
    })
  );
  const creamCaseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd0c6b4,
      roughness: 0.46,
      metalness: 0.04,
    })
  );
  const creamDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xa89b87,
      roughness: 0.6,
      metalness: 0.06,
    })
  );
  const ledStripMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6d4bc,
      emissive: 0xc28640,
      emissiveIntensity: 0.35,
      roughness: 0.38,
    })
  );
  const powerLedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x16a34a,
      emissiveIntensity: 0.55,
      roughness: 0.28,
    })
  );

  // Directional soft wall drop shadow + warm cove light-spill wash matching upper-left key light
  addDirectionalBoxShadow(group, kit, trackGeo, 5.4, 4.15, 0.28, -0.32, 0.011);
  addContactAo(group, kit, trackGeo, 4.9, 3.85, 0, -0.1, 0.016);

  // Subtle warm cove light-spill wash bouncing onto the concrete wall around the frame
  const warmWash = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(6.8, 5.4)), kit.warmWashMat);
  warmWash.position.set(0, -0.05, 0.014);
  group.add(warmWash);

  // Braided dark-rubber power cable draping from right shelf corner into a wall junction box
  const cableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.42, -1.58, 0.34),
    new THREE.Vector3(1.56, -2.02, 0.22),
    new THREE.Vector3(1.18, -2.26, 0.08),
  ]);
  const cable = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(cableCurve, 14, 0.028, 7, false)),
    kit.darkMetalMat
  );
  const jBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.38, 0.28, 0.12)),
    kit.brushedMetalMat
  );
  jBox.position.set(1.12, -2.28, 0.06);
  const jPlate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.28, 0.18, 0.02)),
    kit.darkMetalMat
  );
  jPlate.position.set(1.12, -2.28, 0.125);
  group.add(cable, jBox, jPlate);

  // Recessed shadowbox interior back wall
  const backBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.6, 2.55, 0.26)), innerWallMat);
  backBox.position.set(0, 0, 0.13);
  backBox.receiveShadow = true;
  group.add(backBox);

  // Beveled dark anodized outer perimeter frame
  const topFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.96, 0.22, 0.62)), kit.darkMetalMat);
  topFrame.position.set(0, 1.32, 0.28);
  topFrame.castShadow = true;
  const botFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.96, 0.22, 0.62)), kit.darkMetalMat);
  botFrame.position.set(0, -1.32, 0.28);
  botFrame.castShadow = true;
  const leftFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 2.86, 0.62)), kit.darkMetalMat);
  leftFrame.position.set(-1.87, 0, 0.28);
  leftFrame.castShadow = true;
  const rightFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 2.86, 0.62)), kit.darkMetalMat);
  rightFrame.position.set(1.87, 0, 0.28);
  rightFrame.castShadow = true;
  group.add(topFrame, botFrame, leftFrame, rightFrame);

  // Slim brushed-aluminum inner bezel reveal lining the shadowbox opening
  const topTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.54, 0.04, 0.12)), kit.brushedMetalMat);
  topTrim.position.set(0, 1.19, 0.56);
  const botTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.54, 0.04, 0.12)), kit.brushedMetalMat);
  botTrim.position.set(0, -1.19, 0.56);
  const leftTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 2.38, 0.12)), kit.brushedMetalMat);
  leftTrim.position.set(-1.74, 0, 0.56);
  const rightTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 2.38, 0.12)), kit.brushedMetalMat);
  rightTrim.position.set(1.74, 0, 0.56);
  group.add(topTrim, botTrim, leftTrim, rightTrim);

  addFrameCornerScrews(group, kit, trackGeo, 1.87, 1.32, 0.595);

  // Warm overhead diffused LED cove bar with end caps
  const lightStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.85, 0.065, 0.12)), ledStripMat);
  lightStrip.position.set(0, 1.13, 0.34);
  group.add(lightStrip);
  const lightCapGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.09, 0.14));
  for (const cx of [-1.46, 1.46]) {
    const cap = new THREE.Mesh(lightCapGeo, kit.brassMat);
    cap.position.set(cx, 1.13, 0.34);
    group.add(cap);
  }

  // Oiled walnut cantilevered shelf + two steel wall brackets underneath
  const shelf = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.52, 0.18, 1.04)), kit.walnutMat);
  shelf.position.set(0, -1.5, 0.51);
  shelf.castShadow = true;
  shelf.receiveShadow = true;
  group.add(shelf);

  // Subtle brass front inlay lip on walnut shelf
  const shelfLip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.52, 0.032, 0.03)), kit.brassMat);
  shelfLip.position.set(0, -1.5, 1.035);
  group.add(shelfLip);

  const bracketArmGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.34, 0.11));
  const bracketStrutGeo = trackGeo(new THREE.BoxGeometry(0.09, 0.09, 0.72));
  for (const bx of [-1.52, 1.52]) {
    const wallPlate = new THREE.Mesh(bracketArmGeo, kit.darkMetalMat);
    wallPlate.position.set(bx, -1.72, 0.08);
    const strut = new THREE.Mesh(bracketStrutGeo, kit.darkMetalMat);
    strut.position.set(bx, -1.62, 0.42);
    group.add(wallPlate, strut);
    addContactAo(group, kit, trackGeo, 0.42, 0.58, bx, -1.74, 0.02);
  }

  // Retro CRT Monitor desktop base unit
  const crtBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.76, 0.27, 0.82)), creamCaseMat);
  crtBase.position.set(-0.22, -1.01, 0.46);
  crtBase.castShadow = true;
  crtBase.receiveShadow = true;
  group.add(crtBase);

  // Floppy drive slot + power LED + brass knob on base unit
  const driveSlot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.042, 0.04)), kit.darkMetalMat);
  driveSlot.position.set(0.24, -1.0, 0.87);
  const pwrLed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.035, 0.03)), powerLedMat);
  pwrLed.position.set(-0.84, -1.0, 0.87);
  const knobGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.05, 12));
  knobGeo.rotateX(Math.PI / 2);
  const knob = new THREE.Mesh(knobGeo, kit.brassMat);
  knob.position.set(-0.68, -1.0, 0.88);
  group.add(driveSlot, pwrLed, knob);

  // Swivel pedestal neck
  const neck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.12, 0.46)), creamDarkMat);
  neck.position.set(-0.22, -0.82, 0.42);
  group.add(neck);

  // CRT monitor outer housing + tapered bezel frame
  const crtBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.62, 1.24, 0.72)), creamCaseMat);
  crtBody.position.set(-0.22, -0.18, 0.44);
  crtBody.castShadow = true;
  crtBody.receiveShadow = true;
  group.add(crtBody);

  // Recessed dark screen bezel surround
  const bezelFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.38, 1.02, 0.06)), creamDarkMat);
  bezelFrame.position.set(-0.22, -0.17, 0.785);
  group.add(bezelFrame);

  // Top cooling louver vents on CRT casing
  const ventGeo = trackGeo(new THREE.BoxGeometry(0.96, 0.02, 0.035));
  for (let v = 0; v < 4; v++) {
    const vent = new THREE.Mesh(ventGeo, creamDarkMat);
    vent.position.set(-0.22, 0.445, 0.25 + v * 0.11);
    group.add(vent);
  }

  // CRT Phosphor Display Plane
  const screenMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.24, 0.9)),
    trackMat(new THREE.MeshBasicMaterial({ map: crtController.texture }))
  );
  screenMesh.position.set(-0.22, -0.17, 0.82);
  group.add(screenMesh);

  // Subtle curved specular glass sheen pane over CRT screen
  const glassSheenMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.04,
      metalness: 0.0,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
    })
  );
  const glassPane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.26, 0.92)), glassSheenMat);
  glassPane.position.set(-0.22, -0.17, 0.826);
  group.add(glassPane);

  // Subtle angled studio-window glass reflection across front opening of shadowbox
  const frontGlass = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(3.52, 2.38)),
    kit.glassPaneMat
  );
  frontGlass.position.set(0, 0, 0.575);
  group.add(frontGlass);

  // Sculpted mechanical keyboard on shelf with key row strips
  const kbGroup = new THREE.Group();
  kbGroup.position.set(-0.22, -1.36, 0.78);
  kbGroup.rotation.x = 0.13;
  const kbTray = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.48, 0.07, 0.38)), creamCaseMat);
  kbTray.castShadow = true;
  kbGroup.add(kbTray);
  const keyRowGeo = trackGeo(new THREE.BoxGeometry(1.3, 0.03, 0.068));
  for (let r = 0; r < 3; r++) {
    const row = new THREE.Mesh(keyRowGeo, r === 1 ? creamDarkMat : kit.darkMetalMat);
    row.position.set(0, 0.042, -0.1 + r * 0.086);
    kbGroup.add(row);
  }
  const spaceBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.03, 0.052)), kit.brushedMetalMat);
  spaceBar.position.set(0, 0.042, 0.145);
  kbGroup.add(spaceBar);
  group.add(kbGroup);

  // Miniature studio reference speaker perched beside the CRT
  const miniCab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.82, 0.44)), kit.darkMetalMat);
  miniCab.position.set(1.18, -0.96, 0.44);
  miniCab.castShadow = true;
  const miniGrille = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.46, 0.7)), kit.acousticMeshMat);
  miniGrille.position.set(1.18, -0.96, 0.665);
  const miniWoofer = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.14, 0.022, 8, 20)),
    kit.brassMat
  );
  miniWoofer.position.set(1.18, -1.07, 0.67);
  const miniTweeter = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.065, 0.015, 8, 16)),
    kit.brushedMetalMat
  );
  miniTweeter.position.set(1.18, -0.78, 0.67);
  group.add(miniCab, miniGrille, miniWoofer, miniTweeter);

  return { group, geos, mats };
}

/**
 * Mitered oiled-walnut studio blueprint board with slate cork texture, pinned cyanotype sheet,
 * machined brass pushpins, calibration blocks, and recessed warm cove illumination.
 */
export function createCorkboardAlcove(
  blueprintTex: THREE.CanvasTexture,
  kit: DioramaMaterialKit
): DioramaBuildResult {
  const { geos, mats, trackGeo, trackMat } = createTracker();
  const group = new THREE.Group();

  const warmStripMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe8d6bc,
      emissive: 0xc28640,
      emissiveIntensity: 0.32,
      roughness: 0.38,
    })
  );
  const blueprintMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: blueprintTex,
      roughness: 0.94,
      metalness: 0.01,
    })
  );

  // Directional soft wall drop shadow + subtle warm picture-light bounce wash
  addDirectionalBoxShadow(group, kit, trackGeo, 5.65, 4.15, 0.26, -0.3, 0.011);
  addContactAo(group, kit, trackGeo, 5.2, 3.8, 0, -0.1, 0.016);
  const shelfShadow = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(4.75, 0.95)),
    kit.trackShadowMat
  );
  shelfShadow.position.set(0.14, -1.86, 0.015);
  group.add(shelfShadow);
  const corkWash = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(6.0, 4.4)), kit.warmWashMat);
  corkWash.position.set(0, 0.14, 0.014);
  group.add(corkWash);

  // Fine woven dark-charcoal studio pinboard backing
  const backBoard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.85, 2.48, 0.22)), kit.corkMat);
  backBoard.position.set(0, 0, 0.11);
  backBoard.receiveShadow = true;
  group.add(backBoard);

  // Mitered walnut outer frame + dark recessed interior rabbet bezel
  const top = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.24, 0.24, 0.44)), kit.walnutMat);
  top.position.set(0, 1.33, 0.23);
  top.castShadow = true;
  const bot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.24, 0.24, 0.44)), kit.walnutMat);
  bot.position.set(0, -1.33, 0.23);
  bot.castShadow = true;
  const left = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 2.9, 0.44)), kit.walnutMat);
  left.position.set(-2.0, 0, 0.23);
  left.castShadow = true;
  const right = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 2.9, 0.44)), kit.walnutMat);
  right.position.set(2.0, 0, 0.23);
  right.castShadow = true;
  group.add(top, bot, left, right);

  // Dark anodized inner picture-frame step molding for crisp shadow depth
  const stepTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.78, 0.045, 0.18)), kit.darkMetalMat);
  stepTop.position.set(0, 1.19, 0.31);
  const stepBot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.78, 0.045, 0.18)), kit.darkMetalMat);
  stepBot.position.set(0, -1.19, 0.31);
  const stepL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.045, 2.38, 0.18)), kit.darkMetalMat);
  stepL.position.set(-1.86, 0, 0.31);
  const stepR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.045, 2.38, 0.18)), kit.darkMetalMat);
  stepR.position.set(1.86, 0, 0.31);
  group.add(stepTop, stepBot, stepL, stepR);

  addFrameCornerScrews(group, kit, trackGeo, 2.0, 1.33, 0.455);

  // Pinned archival cotton drafting vellum sheet with subtle physical 3D corner curl & contact shadow
  const paperShadow = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.38, 1.66)),
    kit.contactAoMat
  );
  paperShadow.position.set(-0.46, 0.11, 0.226);
  paperShadow.rotation.z = 0.018;
  group.add(paperShadow);

  const paperGeo = trackGeo(new THREE.PlaneGeometry(2.26, 1.56, 12, 8));
  const paperPos = paperGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < paperPos.count; i++) {
    const px = paperPos.getX(i) / 1.13;
    const py = paperPos.getY(i) / 0.78;
    // Gentle bow in center + subtle upward curl at untaped corners
    const centerBow = (1 - px * px) * (1 - py * py) * 0.011;
    const cornerCurl = Math.max(0, px * -py) * 0.022 + Math.max(0, -px * py) * 0.018;
    paperPos.setZ(i, centerBow + cornerCurl);
  }
  paperGeo.computeVertexNormals();
  const paper = new THREE.Mesh(paperGeo, blueprintMat);
  paper.position.set(-0.46, 0.14, 0.242);
  paper.rotation.z = 0.018;
  group.add(paper);

  // Aged drafting masking-tape strips on opposite corners + dark bronze thumbtacks
  const tapeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb9aa8c,
      roughness: 0.92,
      metalness: 0.0,
      transparent: true,
      opacity: 0.86,
    })
  );
  const tapeGeo = trackGeo(new THREE.PlaneGeometry(0.28, 0.08));
  const tapeTL = new THREE.Mesh(tapeGeo, tapeMat);
  tapeTL.position.set(-1.49, 0.84, 0.254);
  tapeTL.rotation.z = 0.72;
  const tapeBR = new THREE.Mesh(tapeGeo, tapeMat);
  tapeBR.position.set(0.57, -0.52, 0.254);
  tapeBR.rotation.z = 0.72;
  group.add(tapeTL, tapeBR);

  const pinHeadGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.026, 0.034, 10));
  pinHeadGeo.rotateX(Math.PI / 2);
  const pinOffsets: [number, number][] = [
    [0.54, 0.89],
    [-1.44, -0.54],
  ];
  for (const [px, py] of pinOffsets) {
    const pin = new THREE.Mesh(pinHeadGeo, kit.brassMat);
    pin.position.set(px, py, 0.262);
    group.add(pin);
  }

  // Anodized gunmetal reference calibration plate with machined brass & brushed steel sliders
  const cardMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x303846,
      roughness: 0.44,
      metalness: 0.56,
    })
  );
  const slotMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x10141a,
      roughness: 0.72,
      metalness: 0.25,
    })
  );
  const refCardAo = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.06, 0.78)), kit.contactAoMat);
  refCardAo.position.set(1.24, 0.32, 0.228);
  refCardAo.rotation.z = -0.025;
  group.add(refCardAo);

  const refCard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.96, 0.68, 0.034)), cardMat);
  refCard.position.set(1.24, 0.34, 0.242);
  refCard.rotation.z = -0.025;
  group.add(refCard);

  const plateBezel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.99, 0.71, 0.014)), kit.brushedMetalMat);
  plateBezel.position.set(1.24, 0.34, 0.23);
  plateBezel.rotation.z = -0.025;
  group.add(plateBezel);

  const slotGeo = trackGeo(new THREE.BoxGeometry(0.03, 0.44, 0.016));
  const faderKnobGeo = trackGeo(new THREE.BoxGeometry(0.115, 0.058, 0.042));
  const knobPositions = [0.06, -0.08, 0.12, -0.02];
  const tickGeo = trackGeo(new THREE.BoxGeometry(0.068, 0.008, 0.008));
  for (let i = 0; i < 4; i++) {
    const fx = 0.96 + i * 0.185;
    const slot = new THREE.Mesh(slotGeo, slotMat);
    slot.position.set(fx, 0.34, 0.262);
    slot.rotation.z = -0.025;
    for (let t = -3; t <= 3; t++) {
      const tick = new THREE.Mesh(tickGeo, kit.brushedMetalMat);
      tick.position.set(fx, 0.34 + t * 0.056, 0.258);
      tick.rotation.z = -0.025;
      group.add(tick);
    }
    const knob = new THREE.Mesh(faderKnobGeo, i === 1 ? kit.brassMat : kit.chromeMat);
    knob.position.set(fx, 0.34 + knobPositions[i], 0.282);
    knob.rotation.z = -0.025;
    group.add(slot, knob);
  }

  // Oiled walnut shelf + precision LatheGeometry metrology calibration weights
  const shelf = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.46, 0.16, 0.92)), kit.walnutMat);
  shelf.position.set(0, -1.48, 0.46);
  shelf.castShadow = true;
  shelf.receiveShadow = true;
  group.add(shelf);
  const shelfLip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.46, 0.024, 0.028)), kit.brassMat);
  shelfLip.position.set(0, -1.48, 0.925);
  group.add(shelfLip);

  const buildWeightLathe = (r: number, h: number): THREE.LatheGeometry => {
    const pts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(r * 1.08, 0),
      new THREE.Vector2(r * 1.06, h * 0.09),
      new THREE.Vector2(r * 0.94, h * 0.14),
      new THREE.Vector2(r * 0.88, h * 0.48),
      new THREE.Vector2(r * 0.98, h * 0.78),
      new THREE.Vector2(r * 0.84, h * 0.84),
      new THREE.Vector2(r * 0.48, h * 0.88),
      new THREE.Vector2(r * 0.32, h * 0.96),
      new THREE.Vector2(r * 0.56, h * 1.08),
      new THREE.Vector2(r * 0.52, h * 1.18),
      new THREE.Vector2(r * 0.28, h * 1.25),
      new THREE.Vector2(0, h * 1.26),
    ];
    return trackGeo(new THREE.LatheGeometry(pts, 28));
  };

  const weightSpecs: { x: number; r: number; h: number; mat: THREE.Material; ringMat: THREE.Material }[] = [
    { x: -1.18, r: 0.155, h: 0.38, mat: kit.darkMetalMat, ringMat: kit.brassMat },
    { x: -0.74, r: 0.145, h: 0.54, mat: kit.brassMat, ringMat: kit.darkMetalMat },
    { x: -0.32, r: 0.15, h: 0.44, mat: kit.brushedMetalMat, ringMat: kit.brassMat },
    { x: 0.1, r: 0.118, h: 0.29, mat: kit.darkMetalMat, ringMat: kit.brushedMetalMat },
  ];
  for (const spec of weightSpecs) {
    const wAo = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(spec.r * 3.5, spec.r * 3.1)),
      kit.contactAoMat
    );
    wAo.rotation.x = -Math.PI / 2;
    wAo.position.set(spec.x + 0.05, -1.396, 0.58);
    group.add(wAo);

    const latheGeo = buildWeightLathe(spec.r, spec.h);
    const body = new THREE.Mesh(latheGeo, spec.mat);
    body.position.set(spec.x, -1.4, 0.58);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const collar = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(spec.r * 0.96, 0.012, 8, 24)),
      spec.ringMat
    );
    collar.rotation.x = Math.PI / 2;
    collar.position.set(spec.x, -1.4 + spec.h * 0.14, 0.58);
    const neckRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(spec.r * 0.5, 0.011, 8, 20)),
      spec.ringMat
    );
    neckRing.rotation.x = Math.PI / 2;
    neckRing.position.set(spec.x, -1.4 + spec.h * 0.87, 0.58);
    group.add(collar, neckRing);
  }

  // Sleek recessed gallery picture-light hood + downward warm diffuser (front baffle conceals raw lamp bar)
  const hood = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.85, 0.08, 0.22)), kit.darkMetalMat);
  hood.position.set(0, 1.15, 0.34);
  const valanceLip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.85, 0.055, 0.025)), kit.brassMat);
  valanceLip.position.set(0, 1.125, 0.445);
  const warmBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.68, 0.02, 0.075)), warmStripMat);
  warmBar.position.set(0, 1.105, 0.30);
  group.add(hood, valanceLip, warmBar);

  return { group, geos, mats };
}

/**
 * Miniature precision-machined locomotive and walnut cargo car riding dual brushed-steel rails
 * anchored on oiled-walnut cross-ties and bolted steel wall brackets.
 */
export function createToyTrainProp(kit: DioramaMaterialKit): DioramaBuildResult {
  const { geos, mats, trackGeo, trackMat } = createTracker();
  const group = new THREE.Group();

  const frontCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.15, 0.15, 0.72),
    new THREE.Vector3(-0.7, -0.18, 0.72),
    new THREE.Vector3(0.7, -0.12, 0.72),
    new THREE.Vector3(2.15, 0.22, 0.72),
  ]);
  const backCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.15, 0.15, 0.42),
    new THREE.Vector3(-0.7, -0.18, 0.42),
    new THREE.Vector3(0.7, -0.12, 0.42),
    new THREE.Vector3(2.15, 0.22, 0.42),
  ]);

  const railFront = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(frontCurve, 28, 0.032, 10, false)),
    kit.chromeMat
  );
  const railBack = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(backCurve, 28, 0.032, 10, false)),
    kit.chromeMat
  );
  railFront.castShadow = true;
  railBack.castShadow = true;
  group.add(railFront, railBack);

  // Brass track end-caps
  const capGeo = trackGeo(new THREE.SphereGeometry(0.044, 10, 10));
  for (const curve of [frontCurve, backCurve]) {
    for (const u of [0, 1]) {
      const cap = new THREE.Mesh(capGeo, kit.brassMat);
      cap.position.copy(curve.getPoint(u));
      group.add(cap);
    }
  }

  // Oiled-walnut sleepers bolted across both rails
  const tieGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.065, 0.44));
  for (let i = 0; i <= 11; i++) {
    const u = i / 11;
    const pF = frontCurve.getPoint(u);
    const pB = backCurve.getPoint(u);
    const tan = frontCurve.getTangent(u);
    const tie = new THREE.Mesh(tieGeo, kit.walnutMat);
    tie.position.set(pF.x, pF.y - 0.045, (pF.z + pB.z) * 0.5);
    tie.rotation.z = Math.atan2(tan.y, tan.x);
    group.add(tie);
  }

  // Bolted dark-metal wall brackets + contact AO shadows
  const plateGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.46, 0.06));
  const armGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.14, 0.68));
  const boltGeo = trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.08, 8));
  boltGeo.rotateX(Math.PI / 2);
  for (const bx of [-1.42, 1.42]) {
    addContactAo(group, kit, trackGeo, 0.72, 0.9, bx, -0.22, 0.02);
    const plate = new THREE.Mesh(plateGeo, kit.darkMetalMat);
    plate.position.set(bx, -0.22, 0.04);
    const arm = new THREE.Mesh(armGeo, kit.darkMetalMat);
    arm.position.set(bx, -0.18, 0.38);
    arm.castShadow = true;
    const boltTop = new THREE.Mesh(boltGeo, kit.brassMat);
    boltTop.position.set(bx, -0.08, 0.065);
    const boltBot = new THREE.Mesh(boltGeo, kit.brassMat);
    boltBot.position.set(bx, -0.36, 0.065);
    group.add(plate, arm, boltTop, boltBot);
  }

  // Miniature precision locomotive + cargo car
  const crimsonMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xb91c1c,
      roughness: 0.24,
      metalness: 0.22,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    })
  );
  const forestMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0f5132,
      roughness: 0.48,
      metalness: 0.18,
    })
  );
  const lampMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff0c8,
      emissive: 0xe0a842,
      emissiveIntensity: 0.85,
      roughness: 0.2,
    })
  );

  const trainGroup = new THREE.Group();
  trainGroup.position.set(0.32, 0.08, 0.57);
  trainGroup.rotation.z = 0.08;

  // Chassis frame
  const chassis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.42, 0.12, 0.38)), kit.darkMetalMat);
  chassis.castShadow = true;
  trainGroup.add(chassis);

  // Locomotive boiler cylinder + brass trim bands
  const boilerGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.58, 18));
  boilerGeo.rotateZ(Math.PI / 2);
  const boiler = new THREE.Mesh(boilerGeo, kit.darkMetalMat);
  boiler.position.set(0.4, 0.22, 0);
  boiler.castShadow = true;
  trainGroup.add(boiler);

  const bandGeo = trackGeo(new THREE.TorusGeometry(0.163, 0.015, 8, 20));
  bandGeo.rotateY(Math.PI / 2);
  for (const bx of [0.22, 0.42, 0.62]) {
    const band = new THREE.Mesh(bandGeo, kit.brassMat);
    band.position.set(bx, 0.22, 0);
    trainGroup.add(band);
  }

  // Brass steam dome & tapered smokestack
  const dome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.082, 14, 10)), kit.brassMat);
  dome.position.set(0.34, 0.38, 0);
  const stack = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.068, 0.044, 0.22, 14)), kit.darkMetalMat);
  stack.position.set(0.58, 0.43, 0);
  const stackRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.068, 0.014, 8, 16)), kit.brassMat);
  stackRim.rotation.x = Math.PI / 2;
  stackRim.position.set(0.58, 0.54, 0);
  trainGroup.add(dome, stack, stackRim);

  // Warm headlamp lens in brass bezel
  const lampRing = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.056, 0.06, 0.05, 14)), kit.brassMat);
  lampRing.rotation.z = Math.PI / 2;
  lampRing.position.set(0.7, 0.24, 0);
  const lampLens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.046, 12)), lampMat);
  lampLens.rotation.y = Math.PI / 2;
  lampLens.position.set(0.728, 0.24, 0);
  trainGroup.add(lampRing, lampLens);

  // Beveled crimson cab + overhang roof
  const cab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.44, 0.36)), crimsonMat);
  cab.position.set(0.02, 0.28, 0);
  cab.castShadow = true;
  const cabRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.44, 0.05, 0.42)), kit.brassMat);
  cabRoof.position.set(0.02, 0.52, 0);
  trainGroup.add(cab, cabRoof);

  // Coupled cargo car loaded with miniature brass acoustic weights
  const cargo = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.26, 0.34)), forestMat);
  cargo.position.set(-0.46, 0.19, 0);
  cargo.castShadow = true;
  trainGroup.add(cargo);
  const loadGeo = trackGeo(new THREE.CylinderGeometry(0.065, 0.065, 0.28, 12));
  loadGeo.rotateX(Math.PI / 2);
  for (const lx of [-0.56, -0.4, -0.28]) {
    const drum = new THREE.Mesh(loadGeo, kit.brassMat);
    drum.position.set(lx, 0.33, 0);
    trainGroup.add(drum);
  }

  // Flanged steel wheels + brass side coupling rod
  const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.115, 0.115, 0.042, 16));
  wheelGeo.rotateX(Math.PI / 2);
  const hubGeo = trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 0.055, 10));
  hubGeo.rotateX(Math.PI / 2);
  for (const wx of [-0.48, -0.06, 0.24, 0.54]) {
    for (const wz of [-0.19, 0.19]) {
      const wheel = new THREE.Mesh(wheelGeo, kit.brushedMetalMat);
      wheel.position.set(wx, -0.08, wz);
      const hub = new THREE.Mesh(hubGeo, kit.brassMat);
      hub.position.set(wx, -0.08, wz);
      trainGroup.add(wheel, hub);
    }
  }
  const sideRodGeo = trackGeo(new THREE.BoxGeometry(0.56, 0.025, 0.022));
  const rodF = new THREE.Mesh(sideRodGeo, kit.brassMat);
  rodF.position.set(0.32, -0.08, 0.22);
  const rodB = new THREE.Mesh(sideRodGeo, kit.brassMat);
  rodB.position.set(0.32, -0.08, -0.22);
  trainGroup.add(rodF, rodB);

  group.add(trainGroup);
  return { group, geos, mats };
}

/**
 * Sculpted miniature botanical terrarium shadowbox with glossy resin water base,
 * basalt rock strata, textured moss turf, organic multi-cluster bonsai canopy, and backlit cove glow.
 */
export function createIslandAlcove(kit: DioramaMaterialKit): DioramaBuildResult {
  const { geos, mats, trackGeo, trackMat } = createTracker();
  const group = new THREE.Group();

  // Helper: creates an organically tapered multi-segment tube for gnarled bonsai trunk & branches
  const addTaperedBranch = (
    points: THREE.Vector3[],
    rStart: number,
    rEnd: number,
    tubularSegs: number,
    radialSegs: number,
    mat: THREE.Material
  ) => {
    const curve = new THREE.CatmullRomCurve3(points);
    const frames = curve.computeFrenetFrames(tubularSegs, false);
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const v = new THREE.Vector3();
    for (let i = 0; i <= tubularSegs; i++) {
      const t = i / tubularSegs;
      const p = curve.getPointAt(t);
      const n = frames.normals[i];
      const b = frames.binormals[i];
      const rad = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(t, 0.85));
      for (let j = 0; j <= radialSegs; j++) {
        const theta = (j / radialSegs) * Math.PI * 2;
        const sin = Math.sin(theta);
        const cos = Math.cos(theta);
        // Subtle organic bark gnarl fluting
        const gnarl = 1.0 + 0.08 * Math.sin(theta * 3.0 + t * 9.0);
        const rx = rad * gnarl;
        v.set(
          p.x + rx * (cos * n.x + sin * b.x),
          p.y + rx * (cos * n.y + sin * b.y),
          p.z + rx * (cos * n.z + sin * b.z)
        );
        positions.push(v.x, v.y, v.z);
        const nx = cos * n.x + sin * b.x;
        const ny = cos * n.y + sin * b.y;
        const nz = cos * n.z + sin * b.z;
        normals.push(nx, ny, nz);
        uvs.push(j / radialSegs, t * 2.5);
      }
    }
    const stride = radialSegs + 1;
    for (let i = 0; i < tubularSegs; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = i * stride + j;
        const b = (i + 1) * stride + j;
        const c = (i + 1) * stride + (j + 1);
        const d = i * stride + (j + 1);
        indices.push(a, b, d, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    trackGeo(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  // Softly museum-lit warm-slate gallery linen backing so the bonsai silhouette & needles pop clearly
  const backMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: kit.terrariumBackdropTex,
      roughness: 0.94,
      metalness: 0.02,
      emissive: 0x1a2026,
      emissiveIntensity: 0.12,
    })
  );
  const pinSpotLensMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf0e0c8,
      emissive: 0xc7985a,
      emissiveIntensity: 0.42,
      roughness: 0.32,
    })
  );
  const potMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x4b352c,
      emissive: 0x160c08,
      emissiveIntensity: 0.18,
      roughness: 0.44,
      metalness: 0.06,
      clearcoat: 0.46,
      clearcoatRoughness: 0.28,
    })
  );
  const gravelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x82807a,
      emissive: 0x1c1b18,
      emissiveIntensity: 0.18,
      roughness: 0.95,
      metalness: 0.0,
      bumpMap: kit.foliageBumpTex,
      bumpScale: 0.045,
    })
  );
  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x454c56,
      emissive: 0x11151b,
      emissiveIntensity: 0.18,
      roughness: 0.9,
      metalness: 0.05,
      flatShading: true,
    })
  );
  const mossMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x356138,
      emissive: 0x0d1d0f,
      emissiveIntensity: 0.25,
      roughness: 0.95,
      metalness: 0.0,
      bumpMap: kit.foliageBumpTex,
      bumpScale: 0.065,
    })
  );
  const barkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6d4c35,
      emissive: 0x1d1108,
      emissiveIntensity: 0.26,
      roughness: 0.94,
      metalness: 0.01,
      bumpMap: kit.foliageBumpTex,
      bumpScale: 0.065,
    })
  );

  // Directional soft wall drop shadow + whisper-soft pin-spot bounce wash
  addDirectionalBoxShadow(group, kit, trackGeo, 4.75, 3.8, 0.26, -0.32, 0.011);
  addContactAo(group, kit, trackGeo, 4.35, 3.35, 0, -0.05, 0.016);
  const coolWash = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(5.2, 4.0)), kit.coolWashMat);
  coolWash.position.set(0, 0.08, 0.014);
  group.add(coolWash);

  // Recessed shadowbox interior back wall + soft inner warm museum pin-spot glow
  const back = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.0, 2.25, 0.22)), backMat);
  back.position.set(0, 0, 0.11);
  back.receiveShadow = true;
  group.add(back);

  const innerPinGlow = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.6, 2.05)),
    kit.warmWashMat
  );
  innerPinGlow.position.set(0.06, 0.22, 0.228);
  group.add(innerPinGlow);

  // Deep mitered walnut outer frame + dark anodized inner bezel rabbet
  const top = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.36, 0.22, 0.6)), kit.walnutMat);
  top.position.set(0, 1.19, 0.28);
  top.castShadow = true;
  const bot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.36, 0.22, 0.6)), kit.walnutMat);
  bot.position.set(0, -1.19, 0.28);
  bot.castShadow = true;
  const left = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 2.6, 0.6)), kit.walnutMat);
  left.position.set(-1.57, 0, 0.28);
  left.castShadow = true;
  const right = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 2.6, 0.6)), kit.walnutMat);
  right.position.set(1.57, 0, 0.28);
  right.castShadow = true;
  group.add(top, bot, left, right);

  const rabbetTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.94, 0.04, 0.16)), kit.darkMetalMat);
  rabbetTop.position.set(0, 1.07, 0.42);
  const rabbetBot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.94, 0.04, 0.16)), kit.darkMetalMat);
  rabbetBot.position.set(0, -1.07, 0.42);
  group.add(rabbetTop, rabbetBot);

  // Brushed-brass gallery nameplate centered on lower frame lip
  const plaque = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.72, 0.08, 0.022)), kit.brassMat);
  plaque.position.set(0, -1.19, 0.585);
  group.add(plaque);
  addFrameCornerScrews(group, kit, trackGeo, 1.57, 1.19, 0.585);

  // Discreet museum recessed pin-spot hood + downward emitter (front brass baffle hides direct diode glare)
  const hood = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.85, 0.075, 0.22)), kit.darkMetalMat);
  hood.position.set(0.05, 1.04, 0.35);
  const valanceLip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.85, 0.05, 0.025)), kit.brassMat);
  valanceLip.position.set(0.05, 1.015, 0.455);
  const coveBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.62, 0.02, 0.07)), pinSpotLensMat);
  coveBar.position.set(0.05, 0.998, 0.31);
  group.add(hood, valanceLip, coveBar);

  // Dark basalt display plinth + hand-thrown Tokoname stoneware ceramic bonsai dish (chamfered rounded basin)
  const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.74, 0.09, 0.72)), stoneMat);
  plinth.position.set(0, -1.01, 0.44);
  group.add(plinth);

  const potShape = new THREE.Shape();
  potShape.moveTo(-0.84, 0);
  potShape.lineTo(0.84, 0);
  potShape.lineTo(0.91, 0.21);
  potShape.lineTo(-0.91, 0.21);
  potShape.closePath();
  const potGeo = trackGeo(
    new THREE.ExtrudeGeometry(potShape, {
      depth: 0.52,
      bevelEnabled: true,
      bevelThickness: 0.032,
      bevelSize: 0.028,
      bevelSegments: 2,
    })
  );
  potGeo.center();
  const potBody = new THREE.Mesh(potGeo, potMat);
  potBody.position.set(0.04, -0.84, 0.48);
  potBody.castShadow = true;
  potBody.receiveShadow = true;
  const potRim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, 0.042, 0.62)), potMat);
  potRim.position.set(0.04, -0.735, 0.48);
  const potAccent = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.78, 0.014, 0.57)), kit.brassMat);
  potAccent.position.set(0.04, -0.768, 0.48);
  const footGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.05, 0.46));
  const footL = new THREE.Mesh(footGeo, potMat);
  footL.position.set(-0.62, -0.96, 0.48);
  const footR = new THREE.Mesh(footGeo, potMat);
  footR.position.set(0.7, -0.96, 0.48);
  group.add(potBody, potRim, potAccent, footL, footR);

  // Fine mineral gravel bed & sculpted damp moss mound inside dish
  const soilBed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.7, 0.05, 0.5)), gravelMat);
  soilBed.position.set(0.04, -0.72, 0.48);
  group.add(soilBed);

  const mossMoundA = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.46, 20, 12)), mossMat);
  mossMoundA.scale.set(1.22, 0.22, 0.5);
  mossMoundA.position.set(-0.18, -0.675, 0.47);
  const mossMoundB = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.32, 18, 12)), mossMat);
  mossMoundB.scale.set(1.16, 0.26, 0.48);
  mossMoundB.position.set(0.28, -0.665, 0.47);
  group.add(mossMoundA, mossMoundB);

  // Weathered layered suiseki scholar's stone nestled into the moss beside the roots
  const rockA = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(0.25, 1)), stoneMat);
  rockA.scale.set(1.38, 0.66, 0.72);
  rockA.position.set(-0.56, -0.625, 0.49);
  rockA.rotation.set(0.18, 0.45, -0.2);
  group.add(rockA);

  // Gnarled, tapered Japanese black pine trunk + spreading nebari surface roots
  addTaperedBranch(
    [
      new THREE.Vector3(0.24, -0.66, 0.48),
      new THREE.Vector3(0.14, -0.38, 0.5),
      new THREE.Vector3(0.0, -0.12, 0.47),
      new THREE.Vector3(0.22, 0.16, 0.45),
      new THREE.Vector3(0.16, 0.44, 0.46),
    ],
    0.092,
    0.022,
    20,
    10,
    barkMat
  );

  // Spreading nebari roots gripping the moss
  addTaperedBranch(
    [new THREE.Vector3(0.22, -0.58, 0.48), new THREE.Vector3(0.04, -0.65, 0.52), new THREE.Vector3(-0.16, -0.69, 0.54)],
    0.042,
    0.012,
    8,
    7,
    barkMat
  );
  addTaperedBranch(
    [new THREE.Vector3(0.26, -0.58, 0.48), new THREE.Vector3(0.46, -0.64, 0.52), new THREE.Vector3(0.62, -0.7, 0.51)],
    0.038,
    0.011,
    8,
    7,
    barkMat
  );
  addTaperedBranch(
    [new THREE.Vector3(0.24, -0.58, 0.49), new THREE.Vector3(0.2, -0.66, 0.62)],
    0.03,
    0.01,
    6,
    6,
    barkMat
  );

  // Primary & secondary forked asymmetric branches ending at distinct horizontal cloud pads
  addTaperedBranch(
    [new THREE.Vector3(0.08, -0.22, 0.49), new THREE.Vector3(-0.24, -0.14, 0.52), new THREE.Vector3(-0.56, -0.04, 0.5)],
    0.044,
    0.012,
    12,
    7,
    barkMat
  );
  addTaperedBranch(
    [new THREE.Vector3(-0.2, -0.13, 0.52), new THREE.Vector3(-0.42, 0.08, 0.46), new THREE.Vector3(-0.62, 0.14, 0.44)],
    0.028,
    0.01,
    8,
    6,
    barkMat
  );
  addTaperedBranch(
    [new THREE.Vector3(0.14, 0.04, 0.46), new THREE.Vector3(0.44, 0.08, 0.49), new THREE.Vector3(0.72, 0.14, 0.47)],
    0.038,
    0.011,
    10,
    7,
    barkMat
  );
  addTaperedBranch(
    [new THREE.Vector3(0.18, 0.24, 0.45), new THREE.Vector3(-0.08, 0.34, 0.48), new THREE.Vector3(-0.26, 0.4, 0.47)],
    0.028,
    0.009,
    8,
    6,
    barkMat
  );
  addTaperedBranch(
    [new THREE.Vector3(0.19, 0.34, 0.46), new THREE.Vector3(0.42, 0.4, 0.45)],
    0.022,
    0.008,
    6,
    6,
    barkMat
  );

  // 740 fine botanical pine-needle micro-tufts forming lush layered Kyoto cloud pads
  const padCenters: { x: number; y: number; z: number; rx: number; ry: number; rz: number; count: number }[] = [
    { x: -0.58, y: 0.01, z: 0.49, rx: 0.37, ry: 0.125, rz: 0.22, count: 128 },
    { x: -0.62, y: 0.18, z: 0.45, rx: 0.25, ry: 0.105, rz: 0.18, count: 82 },
    { x: 0.64, y: 0.17, z: 0.47, rx: 0.36, ry: 0.115, rz: 0.21, count: 126 },
    { x: -0.22, y: 0.43, z: 0.47, rx: 0.3, ry: 0.11, rz: 0.19, count: 102 },
    { x: 0.38, y: 0.44, z: 0.45, rx: 0.28, ry: 0.105, rz: 0.18, count: 94 },
    { x: 0.14, y: 0.56, z: 0.46, rx: 0.36, ry: 0.125, rz: 0.21, count: 128 },
    { x: 0.16, y: 0.26, z: 0.48, rx: 0.26, ry: 0.095, rz: 0.17, count: 80 },
  ];

  // Smooth organic rounded botanical needle tuft with micro-scale foliage bump relief
  const tuftGeo = trackGeo(new THREE.IcosahedronGeometry(0.049, 1));
  tuftGeo.scale(1.42, 0.46, 0.96);
  const tuftMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      emissive: 0x09140a,
      emissiveIntensity: 0.08,
      roughness: 0.88,
      metalness: 0.0,
      sheen: 0.36,
      sheenRoughness: 0.68,
      sheenColor: new THREE.Color(0x9bd28c),
      bumpMap: kit.foliageBumpTex,
      bumpScale: 0.068,
      flatShading: false,
    })
  );
  const totalTufts = padCenters.reduce((acc, p) => acc + p.count, 0);
  const tuftInst = new THREE.InstancedMesh(tuftGeo, tuftMat, totalTufts);
  tuftInst.castShadow = true;
  tuftInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const tuftColor = new THREE.Color();
  // Museum-lit Japanese black pine botanical palette (deep shaded evergreen under-canopy -> sunlit olive tips)
  const palette = [0x0c1e12, 0x16331e, 0x254b28, 0x3b6735, 0x538243, 0x6c9c55];
  let idx = 0;
  let rngState = 48271;
  const rnd = () => {
    rngState = (rngState * 1664525 + 1013904223) >>> 0;
    return rngState / 4294967296;
  };
  for (const pad of padCenters) {
    for (let i = 0; i < pad.count; i++) {
      const ang = i * 2.39996 + rnd() * 0.42;
      const dist = Math.sqrt((i + 0.5) / pad.count);
      const px = pad.x + Math.cos(ang) * pad.rx * dist;
      const py = pad.y + (1 - dist * dist) * pad.ry * 0.72 + (rnd() - 0.5) * 0.055;
      const pz = pad.z + Math.sin(ang) * pad.rz * dist;
      dummy.position.set(px, py, pz);
      dummy.rotation.set(
        (rnd() - 0.5) * 0.42,
        ang + (rnd() - 0.5) * 0.55,
        (rnd() - 0.5) * 0.36
      );
      const sc = 0.62 + rnd() * 0.62;
      dummy.scale.set(sc * (0.88 + rnd() * 0.32), sc * 0.85, sc);
      dummy.updateMatrix();
      tuftInst.setMatrixAt(idx, dummy.matrix);
      // Darker leaves tucked underneath/inside, brighter olive tips on upper sun-kissed dome
      const lightFrac = THREE.MathUtils.clamp((py - pad.y + pad.ry) / (pad.ry * 2.1) + rnd() * 0.22, 0, 1);
      const cIdx = Math.min(palette.length - 1, Math.floor(lightFrac * palette.length));
      tuftColor.setHex(palette[cIdx]);
      tuftInst.setColorAt(idx, tuftColor);
      idx++;
    }
  }
  tuftInst.instanceMatrix.needsUpdate = true;
  if (tuftInst.instanceColor) tuftInst.instanceColor.needsUpdate = true;
  tuftInst.computeBoundingSphere();
  group.add(tuftInst);

  // Small river pebbles along plinth & soil edge
  const pebbleGeo = trackGeo(new THREE.DodecahedronGeometry(0.052, 1));
  const pebbleCoords: [number, number, number, number][] = [
    [-0.98, -0.94, 0.54, 0.85],
    [-1.12, -0.94, 0.58, 0.6],
    [1.02, -0.94, 0.55, 0.92],
    [0.54, -0.68, 0.58, 0.55],
    [-0.36, -0.68, 0.58, 0.62],
  ];
  for (const [px, py, pz, ps] of pebbleCoords) {
    const peb = new THREE.Mesh(pebbleGeo, stoneMat);
    peb.scale.set(ps * 1.25, ps * 0.48, ps);
    peb.position.set(px, py, pz);
    group.add(peb);
  }

  // Ultra-subtle anti-glare museum glass front
  const terrariumGlass = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.96, 2.2)),
    kit.glassPaneMat
  );
  terrariumGlass.position.set(0, 0, 0.578);
  group.add(terrariumGlass);

  return { group, geos, mats };
}

/**
 * Chamfered 3.5" floppy disk wall plaque with brushed-steel sliding shutter & crisp print label,
 * above a subtly draped woven green studio pennant hanging from a machined brass rod.
 */
export function createWallBadges(
  floppyTex: THREE.CanvasTexture,
  kit: DioramaMaterialKit
): DioramaBuildResult {
  const { geos, mats, trackGeo, trackMat } = createTracker();
  const group = new THREE.Group();

  const shellMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x22384b,
      roughness: 0.38,
      metalness: 0.2,
      clearcoat: 0.45,
    })
  );
  const labelMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: floppyTex,
      roughness: 0.62,
      metalness: 0.04,
    })
  );
  const clothMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x154d2d,
      roughness: 0.9,
      metalness: 0.02,
      side: THREE.DoubleSide,
    })
  );

  // Soft wall contact shadows behind floppy & pennant
  addContactAo(group, kit, trackGeo, 2.0, 2.05, 0, 0.65, 0.018);
  addContactAo(group, kit, trackGeo, 1.5, 1.8, 0, -1.25, 0.018);

  // Chamfered 3.5" floppy disk body (rounded corner ExtrudeGeometry)
  const diskShape = new THREE.Shape();
  const hw = 0.68;
  const hh = 0.7;
  const cr = 0.06;
  diskShape.moveTo(-hw + cr, -hh);
  diskShape.lineTo(hw - cr, -hh);
  diskShape.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  diskShape.lineTo(hw, hh - cr * 1.6);
  diskShape.lineTo(hw - cr * 1.6, hh);
  diskShape.lineTo(-hw + cr, hh);
  diskShape.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  diskShape.lineTo(-hw, -hh + cr);
  diskShape.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);

  const diskGeo = trackGeo(
    new THREE.ExtrudeGeometry(diskShape, {
      depth: 0.11,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.025,
      bevelSegments: 2,
    })
  );
  diskGeo.center();
  const floppyBody = new THREE.Mesh(diskGeo, shellMat);
  floppyBody.position.set(0, 0.65, 0.12);
  floppyBody.castShadow = true;
  group.add(floppyBody);

  // Brushed-steel sliding shutter with stamped recessed slot
  const shutter = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.76, 0.28, 0.036)),
    kit.brushedMetalMat
  );
  shutter.position.set(0.08, 1.2, 0.205);
  const shutterSlot = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.18, 0.19, 0.015)),
    kit.darkMetalMat
  );
  shutterSlot.position.set(-0.08, 1.2, 0.222);
  const writeProtect = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.09, 0.09, 0.02)),
    kit.brassMat
  );
  writeProtect.position.set(-0.54, 0.14, 0.2);
  group.add(shutter, shutterSlot, writeProtect);

  // Crisp studio label recessed on lower body
  const label = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.96, 0.96)), labelMat);
  label.position.set(0, 0.52, 0.206);
  group.add(label);

  // Pennant mounting bracket + machined brass rod with spherical finials
  const bracket = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.26, 0.14)), kit.darkMetalMat);
  bracket.position.set(0, -0.68, 0.09);
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 1.18, 12));
  poleGeo.rotateZ(Math.PI / 2);
  const pole = new THREE.Mesh(poleGeo, kit.brassMat);
  pole.position.set(0, -0.78, 0.29);
  const finialGeo = trackGeo(new THREE.SphereGeometry(0.048, 12, 10));
  const finL = new THREE.Mesh(finialGeo, kit.brassMat);
  finL.position.set(-0.6, -0.78, 0.29);
  const finR = new THREE.Mesh(finialGeo, kit.brassMat);
  finR.position.set(0.6, -0.78, 0.29);
  group.add(bracket, pole, finL, finR);

  // Gently rippled woven pennant banner
  const flagGeo = trackGeo(new THREE.PlaneGeometry(0.94, 1.08, 10, 12));
  const posAttr = flagGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const py = posAttr.getY(i);
    const hangFrac = THREE.MathUtils.clamp((0.54 - py) / 1.08, 0, 1);
    const waveZ = Math.sin(px * 4.5) * 0.032 * hangFrac + Math.sin(py * 5.2) * 0.015 * hangFrac;
    posAttr.setZ(i, waveZ);
  }
  flagGeo.computeVertexNormals();
  const flag = new THREE.Mesh(flagGeo, clothMat);
  flag.position.set(0, -1.32, 0.29);
  flag.castShadow = true;
  group.add(flag);

  // Embroidered gold border bars & diamond crest
  const borderBarGeo = trackGeo(new THREE.BoxGeometry(0.76, 0.03, 0.014));
  const borderTop = new THREE.Mesh(borderBarGeo, kit.brassMat);
  borderTop.position.set(0, -0.92, 0.305);
  const borderBot = new THREE.Mesh(borderBarGeo, kit.brassMat);
  borderBot.position.set(0, -1.72, 0.315);
  const emblem = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.18, 0)), kit.brassMat);
  emblem.scale.set(0.85, 1.25, 0.14);
  emblem.position.set(0, -1.32, 0.315);
  group.add(borderTop, borderBot, emblem);

  return { group, geos, mats };
}
