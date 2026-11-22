/**
 * Demonstration of Zone Pattern Analysis and Weighting.
 *
 * Call `runZoneDemo(draws)` with REAL draw history. Nothing runs on import and
 * no sample or random data is generated here.
 */

import { Draw } from '../types';
import {
  analyzeZoneTrends,
  countZonePatterns,
  getZoneLabel,
} from './zoneAnalysis';
import {
  getNumberWeightsFromTrends,
  weightsToArray,
} from './zoneWeighting';

export function runZoneDemo(draws: Draw[]): void {
  if (draws.length === 0) {
    console.log('No real draws supplied; nothing to demonstrate.');
    return;
  }
  console.log('='.repeat(60));
  console.log('Zone Pattern Analysis & Weighting Demo');
  console.log('='.repeat(60));
  console.log();

  const sampleDraws = draws;
  console.log(`Using ${sampleDraws.length} real draws`);
  console.log(`First draw: ${JSON.stringify(sampleDraws[0])}`);
  console.log(`Last draw:  ${JSON.stringify(sampleDraws[sampleDraws.length - 1])}`);
  console.log();

  // Count zone patterns
  console.log('-'.repeat(60));
  console.log('Top Zone Patterns:');
  console.log('-'.repeat(60));
  const patterns = countZonePatterns(sampleDraws);
  patterns.slice(0, 5).forEach((p, idx) => {
    console.log(`${idx + 1}. Pattern: ${p.key}`);
    console.log(`   Count: ${p.count} (${((p.count / sampleDraws.length) * 100).toFixed(1)}%)`);
    console.log(`   Zones: ${p.key.split('-').map(z => getZoneLabel(parseInt(z))).join(', ')}`);
    console.log();
  });

  // Analyze zone trends
  console.log('-'.repeat(60));
  console.log('Zone Trends:');
  console.log('-'.repeat(60));
  const trends = analyzeZoneTrends(sampleDraws);
  trends.forEach(trend => {
    const arrow = trend.direction === 'up' ? '↑' : trend.direction === 'down' ? '↓' : '→';
    const color = trend.direction === 'up' ? 'UP' : trend.direction === 'down' ? 'DOWN' : 'FLAT';
    console.log(
      `${getZoneLabel(trend.zoneIdx).padEnd(18)} ${arrow} ${color.padEnd(5)} ` +
      `slope=${trend.slope.toFixed(4)} R²=${trend.rSquared.toFixed(3)} p=${trend.pValue.toFixed(3)}`
    );
  });
  console.log();

  // Generate weights
  console.log('-'.repeat(60));
  console.log('Zone-Based Number Weights:');
  console.log('-'.repeat(60));
  const numberWeights = getNumberWeightsFromTrends(trends, {
    trendScale: 1.0,
    significanceThreshold: 0.1,
  });

  // Show sample weights
  console.log('Sample number weights:');
  [1, 10, 20, 30, 40, 45].forEach(num => {
    console.log(`  Number ${String(num).padStart(2)}: ${numberWeights[num].toFixed(4)}`);
  });
  console.log();

  // Convert to array
  const weightsArray = weightsToArray(numberWeights);
  console.log(`Weights as array: [${weightsArray.slice(0, 5).map(w => w.toFixed(3)).join(', ')}, ...] (length: ${weightsArray.length})`);
  console.log();

  // Show summary statistics
  const avgWeight = weightsArray.reduce((a, b) => a + b, 0) / weightsArray.length;
  const minWeight = Math.min(...weightsArray);
  const maxWeight = Math.max(...weightsArray);
  console.log('Weight Statistics:');
  console.log(`  Average: ${avgWeight.toFixed(4)}`);
  console.log(`  Min:     ${minWeight.toFixed(4)}`);
  console.log(`  Max:     ${maxWeight.toFixed(4)}`);
  console.log(`  Range:   ${(maxWeight - minWeight).toFixed(4)}`);
  console.log();

  // Show how weights could be used
  console.log('-'.repeat(60));
  console.log('Usage Examples:');
  console.log('-'.repeat(60));
  console.log('1. For TTP (Temperature Transition Diagnostics):');
  console.log('   - Multiply transition diagnostic scores by number weights');
  console.log('   - Numbers in trending zones get higher diagnostic scores');
  console.log();
  console.log('2. For Candidate Generation:');
  console.log('   - Use weights in weighted random sampling');
  console.log('   - Bias selection toward numbers in favorable zones');
  console.log();
  console.log('3. For GPWF (Global Pattern Weight Factor):');
  console.log('   - Combine zone weights with existing pattern weights');
  console.log('   - Create multi-factor weighting schemes');
  console.log();

  console.log('='.repeat(60));
  console.log('Demo Complete!');
  console.log('='.repeat(60));
}
