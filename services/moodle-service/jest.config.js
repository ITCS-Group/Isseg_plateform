/**
 * Configuration Jest — tests unitaires du moodle-service (*.spec.ts).
 * Aucun appel réseau vers une vraie instance Moodle : le client HTTP est
 * toujours simulé.
 */
module.exports = {
  testEnvironment: 'node',
  rootDir: '.',
  roots: ['<rootDir>/src'],
  testRegex: '.*\\.spec\\.ts$',
  moduleFileExtensions: ['ts', 'js', 'json'],
  setupFiles: ['reflect-metadata'],
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json', isolatedModules: true }],
  },
  clearMocks: true,
};
