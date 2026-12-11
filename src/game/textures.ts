import * as THREE from 'three';

export interface ProceduralTextureSet {
  plasterWall: THREE.CanvasTexture;
  graffitiWall: THREE.CanvasTexture;
  tiledFloor: THREE.CanvasTexture;
  asphalt: THREE.CanvasTexture;
  rustyDoor: THREE.CanvasTexture;
  woodDoors: THREE.CanvasTexture[];
  breakerPanel: THREE.CanvasTexture;
  greenBin: THREE.CanvasTexture;
  disposeAll: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

function paintBasePlaster(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.fillStyle = '#4e4b45';
  ctx.fillRect(0, 0, w, h);

  // Mottled concrete weathering
  for (let i = 0; i < 650; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const r = 4 + Math.random() * 26;
    const shade = 56 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgba(${shade}, ${shade - 3}, ${shade - 8}, 0.12)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Damp base stain near floor
  const damp = ctx.createLinearGradient(0, h * 0.72, 0, h);
  damp.addColorStop(0, 'rgba(18, 22, 18, 0)');
  damp.addColorStop(1, 'rgba(15, 18, 15, 0.72)');
  ctx.fillStyle = damp;
  ctx.fillRect(0, h * 0.72, w, h * 0.28);

  // Plaster hairline cracks
  ctx.strokeStyle = 'rgba(20, 18, 16, 0.45)';
  ctx.lineWidth = 1.5;
  for (let k = 0; k < 5; k++) {
    let cx = Math.random() * w;
    let cy = Math.random() * h;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 6; s++) {
      cx += (Math.random() - 0.5) * 45;
      cy += Math.random() * 35;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  // 1. Plain Plaster Wall
  const [plainC, plainCtx] = makeCanvas(512, 512);
  paintBasePlaster(plainCtx, 512, 512);
  const plasterWall = finalizeTexture(plainC, aniso, 2, 1);

  // 2. Arabic Graffiti Wall
  const [grafC, grafCtx] = makeCanvas(512, 512);
  paintBasePlaster(grafCtx, 512, 512);

  // Spray paint halo + Arabic street tags
  grafCtx.save();
  grafCtx.textAlign = 'center';
  grafCtx.font = 'bold 54px Tahoma, Arial, sans-serif';
  grafCtx.fillStyle = 'rgba(12, 12, 14, 0.78)';
  grafCtx.fillText('حي النصر 16', 258, 210);
  grafCtx.fillStyle = 'rgba(190, 42, 34, 0.72)';
  grafCtx.fillText('حي النصر 16', 255, 207);

  // Secondary eerie warning tag & drips
  grafCtx.font = 'bold 38px Tahoma, Arial, sans-serif';
  grafCtx.fillStyle = 'rgba(18, 18, 22, 0.85)';
  grafCtx.fillText('احذر بوشكارة', 260, 310);
  grafCtx.fillStyle = 'rgba(218, 165, 32, 0.65)';
  grafCtx.fillText('DZ · 03:00', 145, 118);

  // Paint drips
  grafCtx.fillStyle = 'rgba(170, 32, 26, 0.65)';
  [175, 232, 298, 345].forEach((dx, idx) => {
    grafCtx.fillRect(dx, 212, 3, 24 + idx * 9);
  });
  grafCtx.restore();
  const graffitiWall = finalizeTexture(grafC, aniso, 1, 1);

  // 3. Worn Algerian Tiled Floor (كارو / زليج)
  const [tileC, tileCtx] = makeCanvas(512, 512);
  tileCtx.fillStyle = '#2c2f2d';
  tileCtx.fillRect(0, 0, 512, 512);
  const tileSize = 64;
  for (let y = 0; y < 512; y += tileSize) {
    for (let x = 0; x < 512; x += tileSize) {
      const alt = ((x / tileSize + y / tileSize) % 2) === 0;
      tileCtx.fillStyle = alt ? '#3a3d39' : '#252927';
      tileCtx.fillRect(x + 2, y + 2, tileSize - 4, tileSize - 4);

      // Diamond inner motif
      tileCtx.fillStyle = alt ? '#2e3330' : '#323734';
      tileCtx.beginPath();
      tileCtx.moveTo(x + tileSize / 2, y + 10);
      tileCtx.lineTo(x + tileSize - 10, y + tileSize / 2);
      tileCtx.lineTo(x + tileSize / 2, y + tileSize - 10);
      tileCtx.lineTo(x + 10, y + tileSize / 2);
      tileCtx.closePath();
      tileCtx.fill();
    }
  }
  // Scuff & grime overlay
  for (let i = 0; i < 420; i++) {
    tileCtx.fillStyle = `rgba(12, 12, 10, ${0.06 + Math.random() * 0.14})`;
    tileCtx.fillRect(Math.random() * 512, Math.random() * 512, 8 + Math.random() * 24, 3 + Math.random() * 8);
  }
  const tiledFloor = finalizeTexture(tileC, aniso, 4, 4);

  // 4. Courtyard Asphalt
  const [aspC, aspCtx] = makeCanvas(512, 512);
  aspCtx.fillStyle = '#181a1f';
  aspCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2400; i++) {
    const v = 18 + Math.floor(Math.random() * 28);
    aspCtx.fillStyle = `rgb(${v}, ${v + 1}, ${v + 4})`;
    aspCtx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  // Subtle sidewalk paving seam lines
  aspCtx.strokeStyle = 'rgba(8, 10, 14, 0.55)';
  aspCtx.lineWidth = 2;
  for (let i = 128; i < 512; i += 128) {
    aspCtx.beginPath();
    aspCtx.moveTo(i, 0);
    aspCtx.lineTo(i, 512);
    aspCtx.stroke();
  }
  const asphalt = finalizeTexture(aspC, aniso, 8, 8);

  // 5. Rusty Metal Guard Door
  const [rustC, rustCtx] = makeCanvas(256, 512);
  rustCtx.fillStyle = '#2d3236';
  rustCtx.fillRect(0, 0, 256, 512);
  // Steel cross panels
  rustCtx.strokeStyle = '#191d20';
  rustCtx.lineWidth = 6;
  rustCtx.strokeRect(14, 18, 228, 210);
  rustCtx.strokeRect(14, 250, 228, 240);
  // Oxidized rust streaks
  for (let i = 0; i < 95; i++) {
    const rx = Math.random() * 256;
    const ry = Math.random() * 512;
    rustCtx.fillStyle = `rgba(${105 + Math.random() * 45}, ${42 + Math.random() * 20}, 18, ${0.15 + Math.random() * 0.35})`;
    rustCtx.fillRect(rx, ry, 4 + Math.random() * 18, 12 + Math.random() * 50);
  }
  // Rivets
  rustCtx.fillStyle = '#4f575e';
  for (let ry = 28; ry < 490; ry += 56) {
    rustCtx.beginPath();
    rustCtx.arc(22, ry, 3, 0, Math.PI * 2);
    rustCtx.arc(234, ry, 3, 0, Math.PI * 2);
    rustCtx.fill();
  }
  rustCtx.fillStyle = 'rgba(235, 195, 90, 0.78)';
  rustCtx.font = 'bold 26px Tahoma, Arial, sans-serif';
  rustCtx.textAlign = 'center';
  rustCtx.fillText('غرفة الحراسة', 128, 130);
  const rustyDoor = finalizeTexture(rustC, aniso);

  // 6. Wooden Apartment Doors (101 - 104)
  const woodDoors = ['101', '102', '103', '104'].map((num) => {
    const [wdC, wdCtx] = makeCanvas(256, 512);
    wdCtx.fillStyle = '#3b2416';
    wdCtx.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 140; i++) {
      wdCtx.fillStyle = `rgba(${32 + Math.random() * 35}, ${18 + Math.random() * 20}, 10, 0.25)`;
      wdCtx.fillRect(Math.random() * 256, 0, 2 + Math.random() * 6, 512);
    }
    wdCtx.strokeStyle = '#24140b';
    wdCtx.lineWidth = 8;
    wdCtx.strokeRect(26, 36, 204, 175);
    wdCtx.strokeRect(26, 240, 204, 232);

    // Brass plaque
    wdCtx.fillStyle = '#92702a';
    wdCtx.fillRect(92, 82, 72, 34);
    wdCtx.fillStyle = '#140e06';
    wdCtx.font = 'bold 24px Tahoma, Arial, sans-serif';
    wdCtx.textAlign = 'center';
    wdCtx.fillText(num, 128, 108);

    return finalizeTexture(wdC, aniso);
  });

  // 7. Electrical Breaker Panel Texture
  const [brkC, brkCtx] = makeCanvas(256, 256);
  brkCtx.fillStyle = '#293036';
  brkCtx.fillRect(0, 0, 256, 256);
  brkCtx.strokeStyle = '#15191d';
  brkCtx.lineWidth = 10;
  brkCtx.strokeRect(8, 8, 240, 240);
  // Hazard yellow warning triangle
  brkCtx.fillStyle = '#d99b18';
  brkCtx.beginPath();
  brkCtx.moveTo(128, 44);
  brkCtx.lineTo(176, 126);
  brkCtx.lineTo(80, 126);
  brkCtx.closePath();
  brkCtx.fill();
  brkCtx.fillStyle = '#111';
  brkCtx.font = 'bold 42px Arial, sans-serif';
  brkCtx.textAlign = 'center';
  brkCtx.fillText('⚡', 128, 114);
  brkCtx.fillStyle = '#e4e4e7';
  brkCtx.font = 'bold 26px Tahoma, Arial, sans-serif';
  brkCtx.fillText('قاطع الكهرباء', 128, 185);
  const breakerPanel = finalizeTexture(brkC, aniso);

  // 8. Green Metal Trash Bin Texture
  const [binC, binCtx] = makeCanvas(256, 256);
  binCtx.fillStyle = '#1c422c';
  binCtx.fillRect(0, 0, 256, 256);
  for (let x = 16; x < 256; x += 28) {
    binCtx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    binCtx.fillRect(x, 0, 8, 256);
    binCtx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    binCtx.fillRect(x + 8, 0, 4, 256);
  }
  for (let i = 0; i < 60; i++) {
    binCtx.fillStyle = 'rgba(92, 46, 24, 0.28)';
    binCtx.fillRect(Math.random() * 256, Math.random() * 256, 12, 8);
  }
  const greenBin = finalizeTexture(binC, aniso);

  return {
    plasterWall,
    graffitiWall,
    tiledFloor,
    asphalt,
    rustyDoor,
    woodDoors,
    breakerPanel,
    greenBin,
    disposeAll: () => {
      plasterWall.dispose();
      graffitiWall.dispose();
      tiledFloor.dispose();
      asphalt.dispose();
      rustyDoor.dispose();
      woodDoors.forEach((d) => d.dispose());
      breakerPanel.dispose();
      greenBin.dispose();
    },
  };
}
