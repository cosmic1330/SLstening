export type OfficePoint = readonly [number, number];

export interface OfficeRoom {
  width: number;
  height: number;
  desks: OfficePoint[];
  seats: OfficePoint[];
  lounge: readonly [number, number, number, number];
  exit: OfficePoint;
}

const plankColors = ["#594849", "#624d4d", "#604949", "#654f4c"];
const buildingHeights = [9, 15, 7, 18, 12, 10, 20, 13, 17, 8, 14];
const monitorColors = ["#79c6bc", "#a5cbe4", "#e3bb82", "#9bc9a2"];

export function drawOfficeRoom(context: CanvasRenderingContext2D, room: OfficeRoom) {
  const { width, height, desks, lounge, seats, exit } = room;
  const compact = width < 300;
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    context.fillStyle = color;
    context.fillRect(x, y, w, h);
  };
  const plant = (x: number, y: number) => {
    rect(x - 6, y + 5, 16, 4, "#402f32");
    rect(x - 4, y - 2, 11, 9, "#a06a50");
    rect(x - 3, y + 4, 9, 3, "#73483c");
    rect(x + 1, y - 12, 2, 11, "#4f765e");
    rect(x - 6, y - 16, 7, 7, "#517363");
    rect(x + 1, y - 20, 5, 13, "#72997b");
    rect(x + 5, y - 13, 6, 5, "#90ab84");
    rect(x - 4, y - 15, 3, 2, "#94ad82");
  };

  rect(0, 0, width, height, "#1c2731");
  rect(5, 5, width - 10, 36, "#48535e");
  rect(5, 31, width - 10, 10, "#384451");
  rect(5, 41, width - 10, height - 46, "#493d40");
  // Staggered floorboards leave the furniture and walking paths easy to read.
  context.save();
  context.beginPath();
  context.rect(5, 41, width - 10, height - 46);
  context.clip();
  for (let y = 41, row = 0; y < height; y += 9, row++) {
    for (let x = 5 - (row % 3) * 17, column = 0; x < width; x += 51, column++) {
      rect(x, y, 50, 8, plankColors[(row * 3 + column) % plankColors.length]);
      rect(x + 4 + (row % 3) * 4, y + 2, 15, 1, "#6d5551");
      rect(x + 31, y + 6, 14 - (column % 3) * 3, 1, "#574448");
    }
  }
  context.restore();
  rect(5, 39, width - 10, 3, "#a18375");
  rect(5, 42, width - 10, 3, "#3f353a");

  // One night skyline across the back wall, framed in stained wood.
  const windowX = compact ? 29 : 43;
  const windowWidth = compact ? 174 : 272;
  rect(windowX - 4, 6, windowWidth + 8, 32, "#323844");
  rect(windowX - 3, 6, windowWidth + 6, 30, "#98736b");
  rect(windowX - 1, 8, windowWidth + 2, 25, "#1c2b42");
  rect(windowX, 9, windowWidth, 11, "#282f4e");
  rect(windowX, 20, windowWidth, 12, "#394565");
  rect(windowX + windowWidth - 27, 12, 5, 5, "#edcead");
  for (let x = 0, i = 0; x + 8 < windowWidth; x += 9, i++) {
    const size = buildingHeights[i % buildingHeights.length];
    rect(windowX + x, 32 - size, 8, size, i % 2 ? "#25344d" : "#303e59");
    if (i % 3 !== 1) {
      rect(windowX + x + 2, 28 - (i % 3) * 3, 2, 2, i % 3 ? "#a9897c" : "#e1b783");
      if (size > 12) rect(windowX + x + 5, 24 - (i % 2) * 4, 2, 2, "#6a8b9d");
    }
  }
  for (let x = 1; x < 4; x++) rect(windowX + Math.round(windowWidth * x / 4), 8, 2, 25, "#a27b71");
  rect(windowX - 5, 33, windowWidth + 10, 3, "#be9580");
  rect(windowX - 4, 36, windowWidth + 8, 2, "#5e4e50");

  if (!compact) {
    // Wall display above the lounge, with room for the sign beneath it.
    rect(355, 9, 83, 25, "#273442");
    rect(358, 12, 77, 19, "#344652");
    for (let x = 0; x < 12; x++) {
      const color = x % 4 === 2 ? "#bd8877" : "#79a99a";
      const bar = 4 + buildingHeights[x % buildingHeights.length] % 10;
      rect(362 + x * 6, 28 - bar, 3, bar, color);
    }
    plant(24, 135);
    plant(320, 224);
  }

  desks.forEach(([x, y]) => {
    // Chair and legs sit behind the separate desktop layer.
    rect(x - 28, y + 17, 64, 5, "#453638");
    rect(x + 4, y - 14, 23, 21, "#333842");
    rect(x + 7, y - 17, 17, 15, "#53616d");
    rect(x + 7, y - 17, 17, 3, "#718189");
    rect(x - 26, y + 8, 5, 12, "#5c4037");
    rect(x + 22, y + 10, 11, 9, "#644536");
    rect(x + 24, y + 13, 7, 1, "#a67a5c");
  });

  // The lounge uses a woven rug and two continuous, shared sofas.
  const [rugX, rugY, rugWidth, rugHeight] = lounge;
  rect(rugX + 3, rugY + 4, rugWidth, rugHeight, "#47383f");
  rect(rugX, rugY, rugWidth, rugHeight, "#a57869");
  rect(rugX + 2, rugY + 2, rugWidth - 4, rugHeight - 4, "#364e54");
  rect(rugX + 5, rugY + 5, rugWidth - 10, rugHeight - 10, "#435b61");
  for (let x = rugX + 6; x < rugX + rugWidth - 6; x += 6) {
    rect(x, rugY + 3, 2, 1, "#cfab8d");
    rect(x, rugY + rugHeight - 4, 2, 1, "#cfab8d");
  }
  for (let row = 0; row < seats.length; row += 4) {
    const [start, y] = seats[row];
    const stop = seats[row + 3][0];
    rect(start - 12, y - 17, stop - start + 24, 23, "#30434b");
    rect(start - 12, y - 19, stop - start + 24, 9, "#689988");
    for (const [x] of seats.slice(row, row + 4)) {
      rect(x - 11, y - 11, 22, 13, "#4c8179");
      rect(x - 9, y - 9, 18, 2, "#74a596");
      rect(x - 9, y + 1, 18, 2, "#3a665f");
    }
    rect(start - 14, y - 14, 4, 16, "#8bb29f");
    rect(stop + 10, y - 14, 4, 16, "#8bb29f");
    rect(stop - 7, y - 15, 10, 7, row ? "#9ca3c3" : "#d3a58a");
    rect(stop - 6, y - 15, 8, 2, "#e2bba0");
  }
  const tableY = Math.floor((seats[0][1] + seats[4][1]) / 2) - 3;
  const tableX = Math.floor(rugX + rugWidth / 2) - 22;
  rect(tableX, tableY + 10, 46, 5, "#30474f");
  rect(tableX + 2, tableY, 42, 11, "#af856c");
  rect(tableX + 3, tableY, 40, 2, "#d5ae8a");
  rect(tableX + 8, tableY + 3, 9, 5, "#655166");
  rect(tableX + 28, tableY + 3, 5, 5, "#e6c6a3");
  rect(tableX + 29, tableY + 4, 3, 2, "#735446");
  if (!compact) plant(rugX + 14, rugY + rugHeight - 12);

  // The threshold lines up with the destination of the departure animation.
  const [exitX, exitY] = exit;
  rect(exitX - 18, exitY - 9, 36, 14, "#332f38");
  rect(exitX - 16, exitY - 9, 32, 9, "#4a514f");
  rect(exitX - 13, exitY - 8, 26, 7, "#799585");
  rect(exitX - 14, exitY, 28, 3, "#c7a788");
  rect(exitX - 12, exitY + 3, 24, 2, "#786454");
}

export function drawOfficeDesktops(context: CanvasRenderingContext2D, { desks, width, height }: OfficeRoom) {
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    context.fillStyle = color;
    context.fillRect(x, y, w, h);
  };
  context.clearRect(0, 0, width, height);
  desks.forEach(([x, y], index) => {
    const light = monitorColors[index % monitorColors.length];
    rect(x - 28, y - 3, 61, 12, "#af7d59");
    rect(x - 27, y - 3, 59, 2, "#d5a77d");
    rect(x - 28, y + 8, 61, 5, "#825941");
    rect(x - 25, y + 12, 55, 2, "#684737");
    rect(x - 24, y - 16, 25, 15, "#26343e");
    rect(x - 22, y - 14, 21, 11, "#304b58");
    rect(x - 15, y - 1, 7, 3, "#2e363d");
    for (let column = 0; column < 4; column++) {
      const bar = 2 + (column * 2 + index * 3) % 7;
      rect(x - 20 + column * 4, y - 5 - bar, 2, bar, light);
    }
    rect(x + 3, y + 3, 18, 4, "#51434a");
    rect(x + 5, y + 3, 14, 1, "#a38a82");
    if (index % 2 === 0) {
      rect(x + 25, y, 5, 6, light);
      rect(x + 26, y, 3, 1, "#3c4447");
      rect(x + 30, y + 2, 2, 2, light);
    } else {
      rect(x + 25, y, 5, 6, "#e7cba2");
      rect(x + 26, y + 2, 3, 1, "#b98b6b");
    }
  });
}
