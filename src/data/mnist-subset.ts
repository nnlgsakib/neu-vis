
export const MNIST_SUBSET: { label: number; data: number[] }[] = [];

function generateDataset() {
  if (typeof document === 'undefined') return;

  const canvas = document.createElement('canvas');
  const size = 280;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

  const VARIANTS = 400; // Large dataset for Tanh convergence

  for (let digit = 0; digit <= 9; digit++) {
    for (let variant = 0; variant < VARIANTS; variant++) {
      ctx.fillStyle = 'black';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = 'white';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 22 + Math.random() * 12; 

      // Less shifting needed here because we auto-center later
      // But we still vary scale and rotation
      const centerX = size / 2;
      const centerY = size / 2;
      const shiftX = (Math.random() - 0.5) * 60;
      const shiftY = (Math.random() - 0.5) * 60;
      const scale = 0.65 + Math.random() * 0.45;
      const rotation = (Math.random() - 0.5) * 0.7; 

      ctx.save();
      ctx.translate(centerX + shiftX, centerY + shiftY);
      ctx.rotate(rotation);
      ctx.scale(scale, scale);
      ctx.beginPath();
      
      const r = 80; 
      const j = () => (Math.random() - 0.5) * 15;

      switch (digit) {
        case 0: 
          ctx.moveTo(0, -r + j());
          ctx.bezierCurveTo(r + j(), -r + j(), r + j(), r + j(), 0, r + j());
          ctx.bezierCurveTo(-r + j(), r + j(), -r + j(), -r + j(), 0, -r + j());
          ctx.closePath();
          break;
        case 1: 
          ctx.moveTo(j(), -r + j()); ctx.lineTo(j(), r + j());
          if (Math.random() > 0.7) { ctx.moveTo(-20, r); ctx.lineTo(20, r); }
          if (Math.random() > 0.7) { ctx.moveTo(0, -r); ctx.lineTo(-15, -r + 20); }
          break;
        case 2:
          ctx.moveTo(-r/2 + j(), -r/2 + j());
          ctx.bezierCurveTo(-r/2, -r - 10, r/2 + 10, -r - 10, r/2, -r/2 + j()); 
          ctx.bezierCurveTo(r/2, 0, -r/2, r, -r/2 + j(), r); 
          ctx.lineTo(r/2 + j(), r); 
          break;
        case 3:
          ctx.moveTo(-r/2 + j(), -r + j());
          ctx.lineTo(r/2 + j(), -r + j());
          ctx.lineTo(0, -10 + j()); 
          ctx.bezierCurveTo(r, -10, r, r, -r/2 + j(), r - 10);
          break;
        case 4:
          if (Math.random() > 0.5) {
             ctx.moveTo(r/2 + j(), r + j()); ctx.lineTo(r/2 + j(), -r + j()); 
             ctx.lineTo(-r/2 + j(), 0 + j()); ctx.lineTo(r + j(), 0 + j()); 
          } else {
             ctx.moveTo(r/3, r); ctx.lineTo(r/3, -r);
             ctx.moveTo(r/3, -r/2); ctx.lineTo(-r/2, 0); ctx.lineTo(r, 0);
          }
          break;
        case 5:
          ctx.moveTo(r/2 + j(), -r + j()); ctx.lineTo(-r/2 + j(), -r + j()); 
          ctx.lineTo(-r/2 + j(), -10 + j()); 
          ctx.bezierCurveTo(-r/2, -10, r + 10, -20, r, 20); 
          ctx.bezierCurveTo(r, r + 10, -r/2, r + 10, -r/2 + j(), r);
          break;
        case 6:
          ctx.arc(0, 10, r/2, 0, Math.PI*2); 
          ctx.moveTo(r/2, 10);
          ctx.bezierCurveTo(r/2, -r, -r/3, -r - 20, -r/4 + j(), -r + j()); 
          break;
        case 7:
          ctx.moveTo(-r/2 + j(), -r + j()); ctx.lineTo(r/2 + j(), -r + j()); 
          ctx.lineTo(-r/3 + j(), r + j()); 
          if (Math.random() > 0.5) { ctx.moveTo(-10, 0); ctx.lineTo(20, 0); }
          break;
        case 8:
          ctx.beginPath(); ctx.ellipse(0, -r/2 + 5, r/2 * 0.85, r/2 * 0.8, 0, 0, Math.PI*2); ctx.stroke();
          ctx.beginPath(); ctx.ellipse(0, r/2 - 5, r/2 * 0.95, r/2 * 0.9, 0, 0, Math.PI*2);
          break;
        case 9:
          ctx.arc(0, -r/4, r/2, 0, Math.PI*2); 
          ctx.moveTo(r/2, -r/4);
          ctx.bezierCurveTo(r/2, r, -r/3, r, -r/3 + j(), r + j()); 
          break;
      }
      ctx.stroke();
      ctx.restore();

      const imageData = ctx.getImageData(0, 0, size, size);
      const rawPixels = imageData.data;
      const inputData = new Array(196);
      const cellSize = 20;

      for (let y = 0; y < 14; y++) {
        for (let x = 0; x < 14; x++) {
          let sum = 0;
          let count = 0;
          for (let dy = 0; dy < 20; dy += 2) {
            for (let dx = 0; dx < 20; dx += 2) {
              const px = (x * cellSize + dx);
              const py = (y * cellSize + dy);
              const index = (py * size + px) * 4;
              sum += rawPixels[index]; 
              count++;
            }
          }
          let val = (sum / count) / 255;
          if (Math.random() > 0.95) val += Math.random() * 0.1; 
          inputData[y * 14 + x] = val > 0.05 ? val : 0; 
        }
      }

      // CENTER THE GENERATED DATA TOO!
      const centered = centerContent(inputData);
      MNIST_SUBSET.push({ label: digit, data: centered });
    }
  }
}

// Same centering logic as DrawingPad to ensure domain match
function centerContent(input: number[]): number[] {
    const size = 14;
    let sumX = 0, sumY = 0, mass = 0;
    for(let i=0; i<196; i++) {
        const val = input[i];
        sumX += (i % size) * val;
        sumY += Math.floor(i / size) * val;
        mass += val;
    }
    if (mass < 1) return input; 
    const cx = sumX / mass;
    const cy = sumY / mass;
    const shiftX = 6.5 - cx;
    const shiftY = 6.5 - cy;
    
    const output = new Array(196).fill(0);
    for(let y=0; y<size; y++) {
        for(let x=0; x<size; x++) {
            const srcX = x - shiftX;
            const srcY = y - shiftY;
            const x0 = Math.floor(srcX);
            const y0 = Math.floor(srcY);
            if(x0 >= -1 && x0 < size && y0 >= -1 && y0 < size) {
                const wx = srcX - x0;
                const wy = srcY - y0;
                const getP = (px: number, py: number) => {
                    if (px < 0 || px >= size || py < 0 || py >= size) return 0;
                    return input[py * size + px];
                };
                const i00 = getP(x0, y0);
                const i10 = getP(x0 + 1, y0);
                const i01 = getP(x0, y0 + 1);
                const i11 = getP(x0 + 1, y0 + 1);
                const val = (i00 * (1 - wx) + i10 * wx) * (1 - wy) + (i01 * (1 - wx) + i11 * wx) * wy;
                output[y * size + x] = val;
            }
        }
    }
    return output;
}

generateDataset();
