'use strict';

/**
 * Canonical registry of all 11 Shopixo Nepal backend microservices,
 * their configured port env keys, default ports, and log prefix styles.
 */
const SERVICES = [
  { name: 'api-gateway', shortName: 'gateway', portEnv: 'API_GATEWAY_PORT', defaultPort: 3000, color: 'cyan.bold' },
  { name: 'identity-service', shortName: 'identity', portEnv: 'IDENTITY_SERVICE_PORT', defaultPort: 3001, color: 'green' },
  { name: 'user-service', shortName: 'user', portEnv: 'USER_SERVICE_PORT', defaultPort: 3002, color: 'yellow' },
  { name: 'seller-service', shortName: 'seller', portEnv: 'SELLER_SERVICE_PORT', defaultPort: 3003, color: 'blue' },
  { name: 'catalog-service', shortName: 'catalog', portEnv: 'CATALOG_SERVICE_PORT', defaultPort: 3004, color: 'magenta' },
  { name: 'commerce-service', shortName: 'commerce', portEnv: 'COMMERCE_SERVICE_PORT', defaultPort: 3005, color: 'cyan' },
  { name: 'order-service', shortName: 'order', portEnv: 'ORDER_SERVICE_PORT', defaultPort: 3006, color: 'white' },
  { name: 'inventory-service', shortName: 'inventory', portEnv: 'INVENTORY_SERVICE_PORT', defaultPort: 3007, color: 'gray' },
  { name: 'finance-service', shortName: 'finance', portEnv: 'FINANCE_SERVICE_PORT', defaultPort: 3008, color: 'greenBright' },
  { name: 'logistics-service', shortName: 'logistics', portEnv: 'LOGISTICS_SERVICE_PORT', defaultPort: 3009, color: 'yellowBright' },
  { name: 'engagement-service', shortName: 'engagement', portEnv: 'ENGAGEMENT_SERVICE_PORT', defaultPort: 3010, color: 'magentaBright' },
];

module.exports = { SERVICES };
