import { Injectable, signal, computed } from '@angular/core';

export interface Layer {
  neurons: number;
  weights: number[][]; // [prevNeuron][currentNeuron]
  biases: number[];
  activations: number[]; 
  deltas?: number[];
  // Momentum state
  weightVelocities: number[][];
  biasVelocities: number[];
}

@Injectable({
  providedIn: 'root'
})
export class NeuralNetworkService {
  // Architecture: 196 -> 128 -> 64 -> 10
  // Increased density slightly for "Super Intelligence" while maintaining performance
  readonly inputSize = 14 * 14;
  readonly layerSizes = [128, 64, 10];
  
  // Custom Labels
  labels = signal<string[]>(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
  
  // Hyperparameters optimized for Leaky ReLU + SGD
  readonly initialLearningRate = 0.15; // Aggressive initial learning
  readonly minLearningRate = 0.02; // Keep learning active
  readonly decayRate = 0.000001; // Very slow decay
  readonly momentum = 0.9; // Higher momentum to push through local minima
  
  // State
  layers = signal<Layer[]>([]);
  trainingStep = signal<number>(0);
  currentLoss = signal<number>(0);
  accuracy = signal<number>(0);
  
  currentLearningRate = computed(() => {
     const lr = this.initialLearningRate / (1 + this.decayRate * this.trainingStep());
     return Math.max(lr, this.minLearningRate);
  });

  private accuracyHistory: boolean[] = [];
  private readonly historySize = 1000; // Longer history for stable stats
  
  output = computed(() => {
    const layers = this.layers();
    if (layers.length === 0) return new Array(10).fill(0);
    const out = layers[layers.length - 1].activations;
    if (Number.isNaN(out[0])) return new Array(10).fill(0);
    return out;
  });

  constructor() {
    this.initializeNetwork();
  }

  initializeNetwork() {
    let prevSize = this.inputSize;
    const newLayers: Layer[] = [];

    for (const size of this.layerSizes) {
      const weights: number[][] = [];
      const weightVelocities: number[][] = [];
      const biases: number[] = [];
      const biasVelocities: number[] = [];
      const activations = new Array(size).fill(0);

      for (let i = 0; i < prevSize; i++) {
        const row: number[] = [];
        const vRow: number[] = [];
        for (let j = 0; j < size; j++) {
          // He Initialization (Optimal for Leaky ReLU)
          // Std = sqrt(2 / n_in)
          const std = Math.sqrt(2.0 / prevSize);
          row.push((Math.random() * 2 - 1) * std);
          vRow.push(0);
        }
        weights.push(row);
        weightVelocities.push(vRow);
      }

      for (let j = 0; j < size; j++) {
        biases.push(0.01); 
        biasVelocities.push(0);
      }

      newLayers.push({ 
        neurons: size, 
        weights, 
        biases, 
        activations,
        weightVelocities,
        biasVelocities
      });
      prevSize = size;
    }

    this.layers.set(newLayers);
    this.trainingStep.set(0);
    this.accuracyHistory = [];
    this.accuracy.set(0);
  }

  resetNetwork() {
    this.initializeNetwork();
    this.currentLoss.set(0);
  }

  forward(input: number[]) {
    if (input.length !== this.inputSize) return;

    const layers = this.layers(); 
    let currentInput = input;

    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      const nextActivations = new Array(layer.neurons);

      for (let j = 0; j < layer.neurons; j++) {
        let sum = layer.biases[j];
        const weights = layer.weights;
        
        for (let k = 0; k < currentInput.length; k++) {
          sum += currentInput[k] * weights[k][j];
        }
        
        // Activation Function
        if (i === layers.length - 1) {
          nextActivations[j] = sum; // Linear logits
        } else {
          // Leaky ReLU (Slope 0.01) - Robust against dying ReLU
          nextActivations[j] = sum > 0 ? sum : 0.01 * sum;
        }
      }
      layer.activations = nextActivations;
      currentInput = nextActivations;
    }

    // Softmax with Stability
    const lastLayer = layers[layers.length - 1];
    const logits = lastLayer.activations;
    let max = -Infinity;
    for(let l of logits) if(l > max) max = l;
    if (!Number.isFinite(max)) max = 0;

    const exps = logits.map(l => Math.exp(l - max));
    const sum = exps.reduce((a, b) => a + b, 0);
    lastLayer.activations = exps.map(e => e / (sum + 1e-15));

    this.layers.update(l => [...l]);
  }

  trainStep(input: number[], targetLabel: number) {
    this.forward(input);
    const layers = this.layers();

    // 0. Calculate Accuracy
    const outputLayer = layers[layers.length - 1];
    let maxVal = -1;
    let prediction = -1;
    for(let i=0; i<outputLayer.activations.length; i++) {
        if(outputLayer.activations[i] > maxVal) {
            maxVal = outputLayer.activations[i];
            prediction = i;
        }
    }
    
    const isCorrect = prediction === targetLabel;
    this.accuracyHistory.push(isCorrect);
    if (this.accuracyHistory.length > this.historySize) this.accuracyHistory.shift();
    const acc = this.accuracyHistory.filter(x => x).length / this.accuracyHistory.length;
    this.accuracy.set(acc);

    // 1. Output Deltas (p - y)
    const targets = new Array(10).fill(0);
    targets[targetLabel] = 1;
    outputLayer.deltas = outputLayer.activations.map((a, i) => a - targets[i]);

    // Loss
    let loss = 0;
    for(let i=0; i<10; i++) {
        if(targets[i] === 1) loss += -Math.log(Math.max(outputLayer.activations[i], 1e-10));
    }
    this.currentLoss.set(loss);

    // 2. Backprop
    for (let i = layers.length - 2; i >= 0; i--) {
      const layer = layers[i];
      const nextLayer = layers[i + 1];
      layer.deltas = new Array(layer.neurons).fill(0);

      for (let j = 0; j < layer.neurons; j++) {
        let error = 0;
        for (let k = 0; k < nextLayer.neurons; k++) {
          error += nextLayer.deltas![k] * nextLayer.weights[j][k];
        }
        // Derivative of Leaky ReLU
        layer.deltas[j] = layer.activations[j] > 0 ? error : error * 0.01;
      }
    }

    // 3. Update Weights
    let prevActivations = input;
    const currentLR = this.currentLearningRate();
    const CLIP = 2.0; // Tighter clip for stability with higher LR

    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      for (let j = 0; j < layer.neurons; j++) {
        let delta = layer.deltas![j];
        if (delta > CLIP) delta = CLIP;
        if (delta < -CLIP) delta = -CLIP;
        
        layer.biasVelocities[j] = (this.momentum * layer.biasVelocities[j]) + (currentLR * delta);
        layer.biases[j] -= layer.biasVelocities[j];

        for (let k = 0; k < prevActivations.length; k++) {
           let gradient = delta * prevActivations[k];
           if (gradient > CLIP) gradient = CLIP;
           if (gradient < -CLIP) gradient = -CLIP;

           layer.weightVelocities[k][j] = (this.momentum * layer.weightVelocities[k][j]) + (currentLR * gradient);
           layer.weights[k][j] -= layer.weightVelocities[k][j];
        }
      }
      prevActivations = layer.activations;
    }

    this.trainingStep.update(v => v + 1);
    this.layers.set([...layers]);
  }
}