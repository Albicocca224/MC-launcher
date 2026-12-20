/**
 * Converts Maven coordinates to a file path:
 *   "net.fabricmc:fabric-loader:0.16.0"        -> "net/fabricmc/fabric-loader/0.16.0/fabric-loader-0.16.0.jar"
 *   "org.lwjgl:lwjgl:3.3.3:natives-windows"     -> ".../lwjgl-3.3.3-natives-windows.jar"
 */
export function mavenPath(coords: string): string {
  const [main, ext = 'jar'] = coords.split('@') as [string, string?];
  const [group, artifact, version, classifier] = main.split(':');
  if (!group || !artifact || !version) throw new Error(`Bad Maven coordinates: ${coords}`);
  const file = `${artifact}-${version}${classifier ? `-${classifier}` : ''}.${ext}`;
  return [...group.split('.'), artifact, version, file].join('/');
}

/** "group:artifact[:classifier]" without the version, used to spot duplicate libraries. */
export function libraryKey(coords: string): string {
  const [group, artifact, , classifier] = coords.split('@')[0]!.split(':');
  return [group, artifact, classifier].filter(Boolean).join(':');
}
