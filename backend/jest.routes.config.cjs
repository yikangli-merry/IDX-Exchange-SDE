module.exports = {
  testEnvironment: "node",
  testMatch: ["<rootDir>/test/routes/**/*.test.js"],
  collectCoverageFrom: ["src/routes/properties.js"],
  coverageReporters: ["text", "lcov"],
  coverageThreshold: {
    "./src/routes/properties.js": { lines: 70, statements: 70 },
  },
};
