import { describe, expect, it } from 'vitest';
import { libraryKey, mavenPath } from './maven';

describe('mavenPath', () => {
  it('builds paths from coordinates', () => {
    expect(mavenPath('net.fabricmc:fabric-loader:0.19.5')).toBe(
      'net/fabricmc/fabric-loader/0.19.5/fabric-loader-0.19.5.jar',
    );
    expect(mavenPath('org.lwjgl:lwjgl:3.3.3:natives-windows')).toBe(
      'org/lwjgl/lwjgl/3.3.3/lwjgl-3.3.3-natives-windows.jar',
    );
    expect(mavenPath('a.b:c:1@zip')).toBe('a/b/c/1/c-1.zip');
  });

  it('rejects bad coordinates', () => {
    expect(() => mavenPath('nope')).toThrow();
  });
});

describe('libraryKey', () => {
  it('ignores the version but keeps the classifier', () => {
    expect(libraryKey('org.ow2.asm:asm:9.3')).toBe('org.ow2.asm:asm');
    expect(libraryKey('org.lwjgl:lwjgl:3.3.3:natives-windows')).toBe(
      'org.lwjgl:lwjgl:natives-windows',
    );
  });
});
