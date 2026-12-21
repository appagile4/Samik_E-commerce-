const Module = require('node:module');
const path = require('node:path');

const originalResolve = Module._resolveFilename;
const distSrcRoot = path.resolve('.test-dist', 'src');
const asyncMem = new Map();
const secureMem = new Map();

Module._resolveFilename = function (request, parent, isMain, options) {
  if (request.startsWith('@/')) {
    const mapped = path.join(distSrcRoot, request.slice(2));
    return originalResolve.call(this, mapped, parent, isMain, options);
  }
  return originalResolve.call(this, request, parent, isMain, options);
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'react-native') {
    return {
      Platform: { OS: 'android', select: (obj) => obj.android ?? obj.default },
    };
  }
  if (request === 'expo-constants') {
    return {
      __esModule: true,
      default: { expoConfig: { hostUri: 'localhost:8081' } },
      ExecutionEnvironment: { StoreClient: 'storeClient' },
    };
  }
  if (request === 'expo-secure-store') {
    return {
      WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
      setItemAsync: async (k, v) => {
        secureMem.set(k, v);
      },
      getItemAsync: async (k) => secureMem.get(k) ?? null,
      deleteItemAsync: async (k) => {
        secureMem.delete(k);
      },
    };
  }
  if (request === '@react-native-async-storage/async-storage') {
    return {
      __esModule: true,
      default: {
        getItem: async (k) => asyncMem.get(k) ?? null,
        setItem: async (k, v) => {
          asyncMem.set(k, v);
        },
        removeItem: async (k) => {
          asyncMem.delete(k);
        },
      },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
