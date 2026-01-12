import { Component, ElementRef, ViewChild, AfterViewInit, OnDestroy, effect, input, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NeuralNetworkService, Layer } from '../../services/neural-network.service';

declare const THREE: any;

@Component({
  selector: 'app-network-viz',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="relative w-full h-full rounded-lg overflow-hidden bg-slate-900 shadow-inner cursor-move group" 
         (mousedown)="onMouseDown($event)" 
         (mouseup)="onMouseUp()" 
         (mouseleave)="onMouseUp()"
         (mousemove)="onMouseMove($event)" 
         (wheel)="onWheel($event)"
         (contextmenu)="$event.preventDefault()">
        
        <!-- Controls Help -->
        <div class="absolute top-4 left-4 pointer-events-none z-10 opacity-50 group-hover:opacity-100 transition-opacity duration-300">
            <div class="bg-black/40 backdrop-blur-sm p-3 rounded border border-white/10 text-xs text-slate-300">
              <p class="font-bold text-white mb-1">Interactive 3D View</p>
              <ul class="space-y-1">
                <li class="flex items-center gap-2"><span class="w-1.5 h-1.5 rounded-full bg-cyan-400"></span> Left Drag: Rotate</li>
                <li class="flex items-center gap-2"><span class="w-1.5 h-1.5 rounded-full bg-pink-400"></span> Right Drag: Pan</li>
                <li class="flex items-center gap-2"><span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span> Scroll: Zoom</li>
              </ul>
            </div>
        </div>

        <!-- Tooltip -->
        @if (tooltipData) {
          <div class="absolute z-20 pointer-events-none bg-slate-800/90 backdrop-blur border border-slate-600 rounded p-2 text-xs text-white shadow-xl transform -translate-y-full -translate-x-1/2 -mt-4"
               [style.left.px]="tooltipPos.x" 
               [style.top.px]="tooltipPos.y">
             <div class="font-bold mb-1 text-slate-300 border-b border-slate-600 pb-1">{{ tooltipData.layerName }}</div>
             <div class="grid grid-cols-2 gap-x-3 gap-y-1 font-mono">
               <span class="text-slate-400">Index:</span> <span>{{ tooltipData.index }}</span>
               <span class="text-cyan-400">Act:</span> <span>{{ tooltipData.activation | number:'1.4-4' }}</span>
               @if (tooltipData.bias !== undefined) {
                 <span class="text-purple-400">Bias:</span> <span>{{ tooltipData.bias | number:'1.4-4' }}</span>
               }
               @if (tooltipData.delta !== undefined) {
                 <span class="text-pink-400">Delta:</span> <span>{{ tooltipData.delta | number:'1.4-4' }}</span>
               }
             </div>
          </div>
        }

        <div #container class="w-full h-full"></div>
    </div>
  `,
  styles: [`
    :host { display: block; height: 100%; width: 100%; }
  `]
})
export class NetworkVizComponent implements AfterViewInit, OnDestroy {
  @ViewChild('container') containerRef!: ElementRef<HTMLDivElement>;
  
  currentInput = input<number[]>([]);
  viewMode = input<'activations' | 'deltas'>('activations');

  private scene: any;
  private camera: any;
  private renderer: any;
  private animationId: number = 0;
  private resizeObserver: ResizeObserver | null = null;
  
  // Objects
  private layerGroups: any[] = [];
  private connectionLines: any[] = [];
  private nodeMeshes: any[][] = [];
  
  // Raycaster
  private raycaster: any;
  private mouse: any;
  
  // Tooltip State
  tooltipData: any = null;
  tooltipPos = { x: 0, y: 0 };

  // Interaction State
  private isDragging = false;
  private isPanning = false;
  private previousMousePosition = { x: 0, y: 0 };
  
  // Camera State - Increased radius to fit large layers
  private camRadius = 1400; 
  private camTheta = 0.5; 
  private camPhi = 1.4;   
  private camTarget = { x: 0, y: 0, z: 0 };

  constructor(private nnService: NeuralNetworkService) {
    effect(() => {
      const layers = this.nnService.layers();
      const inputs = this.currentInput();
      const mode = this.viewMode();
      
      if (this.scene) {
        // Build geometry if missing
        if (this.layerGroups.length === 0 && layers.length > 0) {
            this.createNetworkGeometry();
        }
        // Only update if geometry exists and inputs match expected size
        if (this.layerGroups.length > 0) {
            this.updateVisuals(layers, inputs, mode);
        }
      }
    });
  }

  ngAfterViewInit() {
    this.initThree();
    // Try creating geometry immediately if data is available
    if (this.nnService.layers().length > 0) {
        this.createNetworkGeometry();
        this.updateVisuals(this.nnService.layers(), this.currentInput(), this.viewMode());
    }
    this.animate();

    this.resizeObserver = new ResizeObserver(() => this.onResize());
    this.resizeObserver.observe(this.containerRef.nativeElement);
  }

  ngOnDestroy() {
    cancelAnimationFrame(this.animationId);
    this.resizeObserver?.disconnect();
    if (this.renderer) {
        this.renderer.dispose();
    }
  }

  private initThree() {
    const container = this.containerRef.nativeElement;
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020617); 
    this.scene.fog = new THREE.FogExp2(0x020617, 0.0004); // Reduced fog density

    this.camera = new THREE.PerspectiveCamera(50, width / height, 1, 10000);
    this.updateCameraTransform();

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    
    container.appendChild(this.renderer.domElement);

    this.raycaster = new THREE.Raycaster();
    this.raycaster.params.Points.threshold = 2;
    this.mouse = new THREE.Vector2();
  }

  private createNetworkGeometry() {
    // Cleanup existing
    this.layerGroups.forEach(g => this.scene.remove(g));
    this.layerGroups = [];
    this.nodeMeshes = [];
    this.connectionLines = []; // This line removes old line references

    const layers = this.nnService.layers();
    if (layers.length === 0) return;

    // Config matches service architecture
    const layerConfigs: { count: number; type: string; gridWidth?: number; name: string }[] = [
      { count: 196, type: 'grid', gridWidth: 14, name: 'Input Layer' },
      ...this.nnService.layerSizes.map((s, i) => ({ 
          count: s, 
          type: 'column', 
          name: i === this.nnService.layerSizes.length - 1 ? 'Output Layer' : `Hidden Layer ${i+1}` 
      }))
    ];

    const layerSpacing = 350; // Increased spacing
    const totalWidth = (layerConfigs.length - 1) * layerSpacing;
    const startX = -totalWidth / 2;

    layerConfigs.forEach((config, layerIdx) => {
      const group = new THREE.Group();
      group.position.x = startX + layerIdx * layerSpacing;
      this.scene.add(group);
      this.layerGroups.push(group);

      const nodes: any[] = [];
      const nodeGeometry = new THREE.SphereGeometry(1, 16, 16);
      const nodeMaterial = new THREE.MeshBasicMaterial({ color: 0x334155 });

      if (config.type === 'grid' && config.gridWidth) {
        const spacing = 14;
        const offset = (config.gridWidth * spacing) / 2;
        for (let i = 0; i < config.count; i++) {
          const mesh = new THREE.Mesh(nodeGeometry, nodeMaterial.clone());
          const col = i % config.gridWidth!;
          const row = Math.floor(i / config.gridWidth!);
          // Rotate grid to face camera better
          mesh.position.set(0, -(row * spacing) + offset, (col * spacing) - offset);
          mesh.userData = { layerIdx, index: i, layerName: config.name };
          group.add(mesh);
          nodes.push(mesh);
        }
      } else {
        const spacing = config.count > 60 ? 8 : 15; // Denser packing for large layers
        const totalHeight = config.count * spacing;
        for (let i = 0; i < config.count; i++) {
          const mesh = new THREE.Mesh(nodeGeometry, nodeMaterial.clone());
          mesh.position.set(0, (i * spacing) - (totalHeight / 2) + (spacing/2), 0);
          mesh.userData = { layerIdx, index: i, layerName: config.name };
          group.add(mesh);
          nodes.push(mesh);
        }
      }
      this.nodeMeshes.push(nodes);
    });

    // Connections
    for (let i = 0; i < layerConfigs.length - 1; i++) {
      const sourceNodes = this.nodeMeshes[i];
      const targetNodes = this.nodeMeshes[i+1];
      const groupX = this.layerGroups[i].position.x;
      const nextGroupX = this.layerGroups[i+1].position.x;

      // Use a single buffer geometry for all lines between two layers
      const positions: number[] = [];
      const colors: number[] = [];
      
      // Initialize with dark colors to avoid initial "white flash" or "black blob"
      sourceNodes.forEach((src) => {
        targetNodes.forEach((tgt) => {
           positions.push(
             groupX, src.position.y, src.position.z,
             nextGroupX, tgt.position.y, tgt.position.z
           );
           // Default to very faint blue
           colors.push(0.02, 0.02, 0.05, 0.02, 0.02, 0.05);
        });
      });

      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

      const material = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.15, // Low opacity to prevent accumulation artifacts
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });

      const lines = new THREE.LineSegments(geometry, material);
      // Ensure lines don't get culled if camera is close
      lines.frustumCulled = false; 
      this.scene.add(lines);
      this.connectionLines.push({ mesh: lines, sourceCount: sourceNodes.length, targetCount: targetNodes.length });
    }
  }

  private updateVisuals(layers: Layer[], inputs: number[], mode: 'activations' | 'deltas') {
    if (this.nodeMeshes.length === 0) return;
    
    // Safety check for inputs
    const safeInputs = inputs.length === 196 ? inputs : new Array(196).fill(0);

    // 1. Input Layer
    this.nodeMeshes[0].forEach((mesh, i) => {
        const val = safeInputs[i] || 0;
        mesh.userData.activation = val;
        
        if (mode === 'deltas') {
             mesh.material.color.setHex(0x1e293b);
             mesh.scale.setScalar(1);
        } else {
             const intensity = val;
             mesh.material.color.setRGB(0.2 + intensity * 0.8, 0.3 + intensity * 0.7, 0.4 + intensity * 0.6);
             mesh.scale.setScalar(1 + intensity * 0.8);
        }
    });

    // 2. Hidden & Output
    for (let i = 0; i < layers.length; i++) {
        const layer = layers[i];
        const nodes = this.nodeMeshes[i+1];
        if (!nodes) continue;
        
        nodes.forEach((mesh, idx) => {
            const act = layer.activations[idx];
            const bias = layer.biases[idx];
            const delta = layer.deltas ? layer.deltas[idx] : 0;
            
            mesh.userData.activation = act;
            mesh.userData.bias = bias;
            mesh.userData.delta = delta;

            if (mode === 'deltas') {
                const d = delta * 30; // Scale for viz
                if (Math.abs(d) < 0.1) {
                    mesh.material.color.setHex(0x1e293b);
                    mesh.scale.setScalar(1);
                } else if (d > 0) {
                    const int = Math.min(d, 1);
                    mesh.material.color.setRGB(0.1, 0.1, 0.5 + 0.5 * int);
                    mesh.scale.setScalar(1 + int);
                } else {
                    const int = Math.min(Math.abs(d), 1);
                    mesh.material.color.setRGB(0.5 + 0.5 * int, 0.1, 0.1);
                    mesh.scale.setScalar(1 + int);
                }
            } else {
                const intensity = Math.max(0, Math.min(act, 1.5));
                // Blue-ish default, Greenish for output
                if (i === layers.length - 1) {
                     // Output Layer: Bright Green/Yellow for high conf
                     mesh.material.color.setHSL(0.35, 1.0, 0.2 + 0.6 * intensity);
                } else {
                     // Hidden: Cyan/Purple
                     mesh.material.color.setHSL(0.6, 0.8, 0.2 + 0.5 * intensity);
                }
                mesh.scale.setScalar(1 + intensity);
            }
        });

        // Update Lines
        if (this.connectionLines[i]) {
            const lineMesh = this.connectionLines[i].mesh;
            const colors = lineMesh.geometry.attributes.color.array;
            const prevActs = i === 0 ? safeInputs : layers[i-1].activations;
            
            // Check sizes to prevent buffer overflow/mismatch
            if (prevActs.length !== this.connectionLines[i].sourceCount || layer.neurons !== this.connectionLines[i].targetCount) {
                 continue; // Skip update if topology changed but geometry not rebuilt yet
            }

            let cIdx = 0;
            for (let s = 0; s < prevActs.length; s++) {
                const sVal = prevActs[s];
                for (let t = 0; t < layer.neurons; t++) {
                    const weight = layer.weights[s][t];
                    const signal = sVal * weight;
                    const absSignal = Math.abs(signal);
                    
                    // Default "off" color (very dark blue/black)
                    let r=0.01, g=0.01, b=0.02;

                    // Only light up if significant signal
                    if (absSignal > 0.1) {
                        const intensity = Math.min(absSignal, 1.5); // Cap at 1.5
                        if (mode === 'deltas') {
                             r=0.05; g=0.05; b=0.05;
                        } else {
                            if (signal > 0) {
                                // Excitatory: Cyan/White
                                r = 0.05 + intensity * 0.3; 
                                g = 0.1 + intensity * 0.6; 
                                b = 0.3 + intensity * 0.7;
                            } else {
                                // Inhibitory: Red/Pink
                                r = 0.3 + intensity * 0.7; 
                                g = 0.05; 
                                b = 0.1 + intensity * 0.2;
                            }
                        }
                    }
                    
                    colors[cIdx++] = r; colors[cIdx++] = g; colors[cIdx++] = b;
                    colors[cIdx++] = r; colors[cIdx++] = g; colors[cIdx++] = b;
                }
            }
            lineMesh.geometry.attributes.color.needsUpdate = true;
        }
    }
  }

  private animate() {
    this.animationId = requestAnimationFrame(() => this.animate());
    
    // Gentle rotation if idle
    if (!this.isDragging && this.layerGroups.length > 0) {
       // Optional: Add subtle drift
    }

    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  // Camera & Interaction
  onMouseDown(event: MouseEvent) {
    this.isDragging = true;
    this.isPanning = event.button === 2;
    this.previousMousePosition = { x: event.clientX, y: event.clientY };
  }

  onMouseUp() {
    this.isDragging = false;
    this.isPanning = false;
  }

  onMouseMove(event: MouseEvent) {
    const rect = this.containerRef.nativeElement.getBoundingClientRect();
    this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.mouse, this.camera);
    const allNodes = this.nodeMeshes.flat();
    const intersects = this.raycaster.intersectObjects(allNodes);

    if (intersects.length > 0) {
        this.tooltipData = intersects[0].object.userData;
        this.tooltipPos = { 
            x: event.clientX - rect.left, 
            y: event.clientY - rect.top 
        };
    } else {
        this.tooltipData = null;
    }

    if (this.isDragging) {
        const deltaX = event.clientX - this.previousMousePosition.x;
        const deltaY = event.clientY - this.previousMousePosition.y;

        if (this.isPanning) {
            const panSpeed = this.camRadius * 0.001;
            this.camTarget.y += deltaY * panSpeed;
            this.camTarget.x -= deltaX * panSpeed * Math.cos(this.camTheta);
            this.camTarget.z += deltaX * panSpeed * Math.sin(this.camTheta);
        } else {
            this.camTheta -= deltaX * 0.005;
            this.camPhi -= deltaY * 0.005;
            // Limit vertical rotation to prevent flipping
            this.camPhi = Math.max(0.1, Math.min(Math.PI - 0.1, this.camPhi));
        }

        this.updateCameraTransform();
        this.previousMousePosition = { x: event.clientX, y: event.clientY };
    }
  }

  onWheel(event: WheelEvent) {
    event.preventDefault();
    this.camRadius += event.deltaY * 0.5;
    this.camRadius = Math.max(100, Math.min(3000, this.camRadius));
    this.updateCameraTransform();
  }

  private updateCameraTransform() {
    this.camera.position.x = this.camTarget.x + this.camRadius * Math.sin(this.camPhi) * Math.sin(this.camTheta);
    this.camera.position.y = this.camTarget.y + this.camRadius * Math.cos(this.camPhi);
    this.camera.position.z = this.camTarget.z + this.camRadius * Math.sin(this.camPhi) * Math.cos(this.camTheta);
    this.camera.lookAt(this.camTarget.x, this.camTarget.y, this.camTarget.z);
  }

  private onResize() {
    if (!this.containerRef) return;
    const width = this.containerRef.nativeElement.clientWidth;
    const height = this.containerRef.nativeElement.clientHeight;
    if (width === 0 || height === 0) return;
    
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }
}