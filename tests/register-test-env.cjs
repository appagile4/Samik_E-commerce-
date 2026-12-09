const Module = require('node:module');
const path = require('node:path');

const originalResolve = Module._resolveFilename;
const distSrcRoot = path.resolve('.test-dist', 'src');
const asyncMem = new Map();

Module._resolveFilename = function (request, parent, isMain, options) {
  if (request.startsWith('@/')) {
    const mapped = path.join(distSrcRoot, request.slice(2));
    return originalResolve.call(this, mapped, parent, isMain, options);
  }
  return originalResolve.call(this, request, parent, isMain, options);
};

// Lightweight module stubs strictly for running pure logic / Redux unit tests in Node.
require.cache[require.resolve('@react-native-async-storage/async-storage')] = undefined;

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'react-native') {
    return {
      Platform: { OS: 'ios', select: (obj) => obj.ios ?? obj.default },
    };
  }
  if (request === 'expo-constants') {
    return {
      __esModule: true,
      default: { expoConfig: { hostUri: 'localhost:8081' } },
    };
  }
  if (request === 'expo-secure-store') {
    const store = new Map();
    return {
      setItemAsync: async (k, v) => {
        store.set(k, v);
      },
      getItemAsync: async (k) => store.get(k) ?? null,
      deleteItemAsync: async (k) => {
        store.delete(k);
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
