const { execSync } = require('child_process');

const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const apps = [
  'api-gateway',
  'identity-service',
  'user-service',
  'seller-service',
  'catalog-service',
  'commerce-service',
  'order-service',
  'inventory-service',
  'finance-service',
  'logistics-service',
  'engagement-service',
];

for (const app of apps) {
  console.log(`\n==> Building ${app}...`);
  execSync(`${npxBin} nest build ${app}`, { stdio: 'inherit' });
}
console.log('\nAll 11 services built successfully!');
