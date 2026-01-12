import { Component, computed, inject } from '@angular/core';
import { NeuralNetworkService } from '../../services/neural-network.service';

@Component({
  selector: 'app-stats-panel',
  template: `
    <div class="bg-slate-800 rounded-lg p-4 shadow-xl border border-slate-700 h-full flex flex-col">
      <h3 class="text-slate-300 text-xs font-bold uppercase tracking-wider mb-4 border-b border-slate-700 pb-2">
        Probabilities
      </h3>
      
      <div class="flex-1 space-y-3 overflow-y-auto">
        @for (prob of probabilities(); track $index) {
          <div class="flex items-center gap-3 group">
            <span class="w-12 text-right font-mono text-sm font-bold truncate" 
                  [title]="nnService.labels()[$index]"
                  [class.text-green-400]="isMax($index)"
                  [class.text-slate-400]="!isMax($index)">
              {{ nnService.labels()[$index] }}
            </span>
            <div class="flex-1 h-3 bg-slate-900 rounded-full overflow-hidden relative">
              <div class="h-full rounded-full transition-all duration-300 ease-out"
                   [style.width.%]="prob * 100"
                   [class.bg-green-500]="isMax($index)"
                   [class.bg-slate-600]="!isMax($index)">
              </div>
            </div>
            <span class="w-10 text-right font-mono text-xs text-slate-400">
              {{ (prob * 100).toFixed(0) }}%
            </span>
          </div>
        }
      </div>

      <div class="mt-6 pt-4 border-t border-slate-700">
        <h3 class="text-slate-300 text-xs font-bold uppercase tracking-wider mb-2">Network Architecture</h3>
        <div class="text-xs text-slate-400 space-y-1 font-mono">
          <div class="flex justify-between">
            <span>Input Layer</span>
            <span>{{ nnService.inputSize }} Nodes</span>
          </div>
          <div class="flex justify-between">
            <span>Hidden Layer 1</span>
            <span>{{ nnService.layerSizes[0] }} Neurons (L-ReLU)</span>
          </div>
          <div class="flex justify-between">
            <span>Hidden Layer 2</span>
            <span>{{ nnService.layerSizes[1] }} Neurons (L-ReLU)</span>
          </div>
          <div class="flex justify-between">
            <span>Output Layer</span>
            <span>{{ nnService.layerSizes[2] }} Classes</span>
          </div>
          <div class="flex justify-between mt-2 pt-2 border-t border-slate-700/50">
            <span>Optimizer</span>
            <span class="text-slate-300">Momentum SGD</span>
          </div>
        </div>
      </div>
    </div>
  `
})
export class StatsPanelComponent {
  nnService = inject(NeuralNetworkService);
  
  probabilities = this.nnService.output;
  
  maxIndex = computed(() => {
    const probs = this.probabilities();
    const max = Math.max(...probs);
    const idx = probs.indexOf(max);
    return idx === -1 ? 0 : idx;
  });

  isMax(index: number) {
    return index === this.maxIndex();
  }
}