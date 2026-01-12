import { Component, inject, signal, computed, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DrawingPadComponent } from './components/drawing-pad/drawing-pad.component';
import { NetworkVizComponent } from './components/network-viz/network-viz.component';
import { StatsPanelComponent } from './components/stats-panel/stats-panel.component';
import { NeuralNetworkService } from './services/neural-network.service';
import { MNIST_SUBSET } from './data/mnist-subset';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, DrawingPadComponent, NetworkVizComponent, StatsPanelComponent],
  templateUrl: './app.component.html'
})
export class AppComponent implements OnDestroy, OnInit {
  nnService = inject(NeuralNetworkService); // public for template access
  
  // Data
  dataset: { label: number; data: number[] }[] = [...MNIST_SUBSET];
  
  // Visual Inputs
  currentVizInput = signal<number[]>(new Array(196).fill(0));
  private userDrawingData: number[] = new Array(196).fill(0);
  
  // Stats
  trainingLoss = this.nnService.currentLoss;
  trainingSteps = this.nnService.trainingStep;
  trainingAccuracy = this.nnService.accuracy;
  viewMode = signal<'activations' | 'deltas'>('activations');
  statusMessage = signal<string>('');
  
  predictedLabel = computed(() => {
    const probs = this.nnService.output();
    const max = Math.max(...probs);
    const idx = probs.indexOf(max);
    return idx === -1 ? '?' : this.nnService.labels()[idx];
  });
  
  maxConfidence = computed(() => {
    const probs = this.nnService.output();
    const max = Math.max(...probs);
    return Number.isFinite(max) ? max : 0;
  });

  isAutoTraining = false;
  showTeachPanel = false;
  private trainInterval: any;

  ngOnInit() {
      this.nnService.forward(this.userDrawingData);
  }

  onImageChange(data: number[]) {
    this.userDrawingData = data;
    if (!this.isAutoTraining) {
        this.currentVizInput.set(data);
        this.nnService.forward(data);
    }
  }

  // -----------------------------------------------------------------------
  // Data & Teaching
  // -----------------------------------------------------------------------

  trainOnDrawing(labelIndex: number) {
      // 1. Train immediately
      const data = [...this.userDrawingData];
      // Train 10 times to reinforce immediately
      for(let i=0; i<10; i++) {
          this.nnService.trainStep(data, labelIndex);
      }
      
      // 2. Add to Dataset for future Auto-Training
      // We add multiple copies to weight it higher
      for(let i=0; i<15; i++) {
          this.dataset.push({ label: labelIndex, data: data });
      }
      
      this.statusMessage.set(`Learned "${this.nnService.labels()[labelIndex]}"!`);
      setTimeout(() => this.statusMessage.set(''), 1500);
  }

  updateLabel(index: number, event: Event) {
      const val = (event.target as HTMLInputElement).value;
      const current = this.nnService.labels();
      current[index] = val;
      this.nnService.labels.set([...current]);
  }
  
  handleFileUpload(event: Event) {
      const input = event.target as HTMLInputElement;
      if (!input.files?.length) return;
      
      const file = input.files[0];
      const reader = new FileReader();
      reader.onload = (e) => {
          try {
              const json = JSON.parse(e.target?.result as string);
              if (Array.isArray(json) && json[0]?.data && json[0]?.label !== undefined) {
                  this.dataset = json;
                  this.statusMessage.set(`Loaded ${json.length} samples`);
                  this.resetNetwork();
              } else {
                  alert('Invalid JSON format. Expected [{data: [], label: 0}, ...]');
              }
          } catch(err) {
              alert('Failed to parse JSON');
          }
      };
      reader.readAsText(file);
  }

  // -----------------------------------------------------------------------
  // Core AI Logic
  // -----------------------------------------------------------------------

  trainOneBatch(updateViz = false) {
     if (this.dataset.length === 0) return;

     // Random sampling
     const idx = Math.floor(Math.random() * this.dataset.length);
     const sample = this.dataset[idx];
     
     this.nnService.trainStep(sample.data, sample.label);
     
     if (updateViz) {
         this.currentVizInput.set(sample.data);
     }
  }

  toggleAutoTrain() {
      this.isAutoTraining = !this.isAutoTraining;
      if (this.isAutoTraining) {
          this.statusMessage.set('Training High Speed...');
          this.trainInterval = setInterval(() => {
              // Extremely high speed training: 50 iterations per 30ms frame
              // = 1666 samples per second
              for(let k=0; k<50; k++) {
                  this.trainOneBatch(k === 49); // Viz only last
              }
          }, 30);
      } else {
          this.stopAutoTrain();
      }
  }

  stopAutoTrain() {
      this.isAutoTraining = false;
      clearInterval(this.trainInterval);
      this.statusMessage.set('');
      this.currentVizInput.set(this.userDrawingData);
      this.nnService.forward(this.userDrawingData);
  }
  
  // -----------------------------------------------------------------------
  // Utils
  // -----------------------------------------------------------------------

  toggleViewMode() {
      this.viewMode.update(m => m === 'activations' ? 'deltas' : 'activations');
  }

  resetNetwork() {
      this.nnService.resetNetwork();
      this.statusMessage.set('Brain Reset');
      setTimeout(() => this.statusMessage.set(''), 1500);
      
      if (!this.isAutoTraining) {
          this.nnService.forward(this.userDrawingData);
      }
  }

  loadRandomSample() {
      if (this.dataset.length === 0) return;
      const idx = Math.floor(Math.random() * this.dataset.length);
      const sample = this.dataset[idx];
      this.userDrawingData = sample.data;
      
      if (!this.isAutoTraining) {
          this.currentVizInput.set(sample.data);
          this.nnService.forward(sample.data);
      }
  }

  ngOnDestroy() {
      clearInterval(this.trainInterval);
  }
}