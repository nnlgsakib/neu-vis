import { Component, ElementRef, ViewChild, AfterViewInit, output, signal } from '@angular/core';

@Component({
  selector: 'app-drawing-pad',
  template: `
    <div class="relative bg-slate-800 rounded-lg p-4 shadow-xl border border-slate-700">
      <div class="flex justify-between items-center mb-2">
        <h3 class="text-slate-300 text-xs font-bold uppercase tracking-wider">Draw Input</h3>
        <button (click)="clear()" class="text-xs bg-slate-700 hover:bg-slate-600 text-white px-2 py-1 rounded transition-colors">
          Clear
        </button>
      </div>
      
      <div class="relative w-[280px] h-[280px] bg-black rounded cursor-crosshair overflow-hidden ring-1 ring-slate-600">
        <!-- Grid overlay -->
        <div class="absolute inset-0 grid grid-cols-14 grid-rows-14 pointer-events-none opacity-20">
          @for (cell of gridCells; track $index) {
            <div class="border border-slate-500"></div>
          }
        </div>
        <canvas #canvas width="280" height="280" 
          (mousedown)="startDrawing($event)" 
          (mousemove)="draw($event)" 
          (mouseup)="stopDrawing()" 
          (mouseleave)="stopDrawing()"
          class="absolute inset-0 touch-none">
        </canvas>
        
        <!-- Placeholder text -->
        @if (!hasDrawn) {
            <div class="absolute inset-0 flex items-center justify-center pointer-events-none opacity-30">
                <span class="text-slate-500 text-2xl font-bold rotate-[-15deg]">DRAW HERE</span>
            </div>
        }
      </div>

      <div class="mt-4 flex justify-between items-center text-xs text-slate-400">
         <span>Position is auto-centered</span>
         <span class="text-emerald-500 font-mono">20x20px Grid</span>
      </div>
    </div>
  `,
  styles: [`
    .grid-cols-14 { grid-template-columns: repeat(14, minmax(0, 1fr)); }
    .grid-rows-14 { grid-template-rows: repeat(14, minmax(0, 1fr)); }
  `]
})
export class DrawingPadComponent implements AfterViewInit {
  @ViewChild('canvas') canvasRef!: ElementRef<HTMLCanvasElement>;
  
  imageChange = output<number[]>();
  hasDrawn = false;
  
  private ctx!: CanvasRenderingContext2D;
  private isDrawing = false;
  gridCells = new Array(196).fill(0); 

  ngAfterViewInit() {
    const canvas = this.canvasRef.nativeElement;
    this.ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    this.ctx.fillStyle = 'black';
    this.ctx.fillRect(0, 0, 280, 280);
    this.ctx.strokeStyle = 'white';
    this.ctx.lineWidth = 26; 
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';
    this.emitGridData(); 
  }

  startDrawing(e: MouseEvent) {
    this.isDrawing = true;
    this.hasDrawn = true;
    this.draw(e);
  }

  draw(e: MouseEvent) {
    if (!this.isDrawing) return;

    const rect = this.canvasRef.nativeElement.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    this.ctx.lineTo(x, y);
    this.ctx.stroke();
    this.ctx.beginPath();
    this.ctx.moveTo(x, y);

    this.emitGridData();
  }

  stopDrawing() {
    this.isDrawing = false;
    this.ctx.beginPath();
    this.emitGridData();
  }

  clear() {
    this.hasDrawn = false;
    this.ctx.fillStyle = 'black';
    this.ctx.fillRect(0, 0, 280, 280);
    this.emitGridData();
  }

  private emitGridData() {
    const inputData: number[] = [];
    const cellSize = 20;

    const imageData = this.ctx.getImageData(0, 0, 280, 280);
    const data = imageData.data;

    // 1. Downsample 280x280 -> 14x14
    for (let y = 0; y < 14; y++) {
      for (let x = 0; x < 14; x++) {
        let sum = 0;
        let count = 0;
        
        for (let dy = 0; dy < 20; dy += 2) {
          for (let dx = 0; dx < 20; dx += 2) {
            const px = (x * cellSize + dx);
            const py = (y * cellSize + dy);
            const index = (py * 280 + px) * 4;
            sum += data[index];
            count++;
          }
        }
        
        const avg = sum / count;
        const val = avg / 255;
        inputData.push(val > 0.05 ? val : 0); 
      }
    }

    // 2. Center of Mass Alignment (Smart Intelligence)
    const centeredData = this.centerContent(inputData);
    this.imageChange.emit(centeredData);
  }

  // Moves the digit to the center of the 14x14 grid
  private centerContent(input: number[]): number[] {
    const size = 14;
    let sumX = 0, sumY = 0, mass = 0;
    
    // Calculate Center of Mass
    for(let i=0; i<196; i++) {
        const val = input[i];
        sumX += (i % size) * val;
        sumY += Math.floor(i / size) * val;
        mass += val;
    }
    
    // If empty or too faint, return original
    if (mass < 1) return input; 
    
    const cx = sumX / mass;
    const cy = sumY / mass;
    
    // Target center is 6.5 (half of 0..13)
    const shiftX = 6.5 - cx;
    const shiftY = 6.5 - cy;
    
    const output = new Array(196).fill(0);
    
    // Resample with shift
    for(let y=0; y<size; y++) {
        for(let x=0; x<size; x++) {
            const srcX = x - shiftX;
            const srcY = y - shiftY;
            
            // Bilinear Interpolation
            const x0 = Math.floor(srcX);
            const y0 = Math.floor(srcY);
            
            if(x0 >= -1 && x0 < size && y0 >= -1 && y0 < size) {
                const wx = srcX - x0;
                const wy = srcY - y0;
                
                // Helper to get pixel safely
                const getP = (px: number, py: number) => {
                    if (px < 0 || px >= size || py < 0 || py >= size) return 0;
                    return input[py * size + px];
                };
                
                const i00 = getP(x0, y0);
                const i10 = getP(x0 + 1, y0);
                const i01 = getP(x0, y0 + 1);
                const i11 = getP(x0 + 1, y0 + 1);
                
                const top = i00 * (1 - wx) + i10 * wx;
                const bot = i01 * (1 - wx) + i11 * wx;
                const val = top * (1 - wy) + bot * wy;
                
                output[y * size + x] = val;
            }
        }
    }
    return output;
  }
}