/**
 * Remembers "player X wants to join server Y" for a few seconds.
 *
 * Flow: the game client calls /session/minecraft/join, then the Minecraft server calls
 * /session/minecraft/hasJoined with the same serverId. We keep this in memory because
 * it only lives for seconds and we run a single backend instance.
 */
export interface PendingJoin {
  userId: string;
  ip: string;
  createdAt: number;
}

export const JOIN_TTL_MS = 30_000;

export class JoinStore {
  private readonly joins = new Map<string, PendingJoin>();

  constructor(private readonly now: () => number = Date.now) {}

  add(serverId: string, userId: string, ip: string): void {
    this.cleanup();
    this.joins.set(serverId, { userId, ip, createdAt: this.now() });
  }

  /** Returns and removes the join for this serverId if it is still fresh. */
  take(serverId: string): PendingJoin | null {
    const join = this.joins.get(serverId);
    if (!join) return null;
    this.joins.delete(serverId);
    return this.now() - join.createdAt <= JOIN_TTL_MS ? join : null;
  }

  private cleanup(): void {
    const cutoff = this.now() - JOIN_TTL_MS;
    for (const [id, join] of this.joins) {
      if (join.createdAt < cutoff) this.joins.delete(id);
    }
  }
}
