/** Minecraft writes UUIDs without dashes ("unsigned"); Postgres stores them with dashes. */
export function toUnsigned(uuid: string): string {
  return uuid.replace(/-/g, '').toLowerCase();
}

export function toDashed(unsigned: string): string | null {
  const hex = unsigned.replace(/-/g, '').toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(hex)) return null;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
