'use strict';
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const manifest = JSON.parse(fs.readFileSync('serving/dist/release-manifest.json', 'utf8'));
if (manifest.commit !== commit) throw Error('Serving release commit mismatch');
const site = '_site';
fs.rmSync(site, { recursive: true, force: true });
fs.mkdirSync(site + '/roofline-lab', { recursive: true });
for (const name of [
  'index.html',
  'mark.svg',
  'silicon.css',
  'silicon.js',
  'dashboard.css',
  'workspace.css',
  'workspace.js',
  'dashboard.js',
  'experiments.js',
  'measurements.js',
  'planner.js',
  'io-profile.js',
  'lab-panels.js',
  'lab-bridge.js',
  'charts.js',
  'flow.js',
  'hardware.js',
  'diagnosis.js',
  'benchmarks.js',
  'model.js',
  'batch.html',
  'moe-inference-simulator.html',
  'styles.css',
  'config.js',
  'app.js',
  'sweep.js',
  'roofline-lab/index.html',
]) {
  fs.writeFileSync(site + '/' + name, execFileSync('git', ['show', commit + ':' + name]));
}
const entry=site+'/index.html';
fs.writeFileSync(entry,fs.readFileSync(entry,'utf8').replace('name="lab-build" content="development"','name="lab-build" content="'+commit+'"'));
fs.cpSync('serving/dist', site + '/serving', { recursive: true });
fs.writeFileSync(site + '/.nojekyll', '');
console.log('Staged ' + commit + ' in ' + site);
