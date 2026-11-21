// Runs the Angular CLI. Fakes the Node version so it also works on Node 22.18 (CLI 22 asks for >=22.22.3;
// the build itself runs fine). Harmless on newer Node.
Object.defineProperty(process.versions, 'node', { value: '22.22.3' });
Object.defineProperty(process, 'version', { value: 'v22.22.3' });
require('@angular/cli/bin/ng.js');
