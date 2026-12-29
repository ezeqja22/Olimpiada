import "@testing-library/jest-dom/vitest";

// No test may open a real connection. Tests of the live forum put their own WebSocket here.
globalThis.WebSocket = undefined;
