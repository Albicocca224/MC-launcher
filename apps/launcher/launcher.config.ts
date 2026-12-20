/**
 * Branding and server settings for the launcher, all in one place.
 * Change these values to rebrand the launcher for your own server.
 */
export const launcherConfig = {
  serverName: 'Cobblemon Server',
  /** Backend URL: accounts, modpack manifest and auth server. No trailing slash. */
  backendUrl: 'https://mc.example.com',
  /** Minecraft server address players connect to ("host" or "host:port"). */
  serverAddress: 'play.example.com',
  discordUrl: 'https://discord.gg/your-invite',
  /** Fallback game versions; the modpack manifest from the backend overrides these (step 5). */
  minecraftVersion: '1.21.1',
  fabricLoaderVersion: '0.19.5',
};
