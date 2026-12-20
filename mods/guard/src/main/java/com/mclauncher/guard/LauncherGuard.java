package com.mclauncher.guard;

import com.mclauncher.guard.mixin.ServerLoginPacketListenerImplAccessor;
import com.mojang.authlib.GameProfile;
import java.io.IOException;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import net.fabricmc.api.DedicatedServerModInitializer;
import net.fabricmc.fabric.api.networking.v1.ServerLoginConnectionEvents;
import net.fabricmc.fabric.api.networking.v1.ServerPlayConnectionEvents;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.network.chat.Component;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Server-side mod: when a player logs in, ask our backend whether they started the game
 * through the launcher with the current modpack. If not, they are disconnected with a
 * friendly message before they enter the world.
 *
 * This stops casual misuse (vanilla clients, extra or outdated mods). It cannot stop a
 * determined player who fakes the launcher's request; the real security is our own accounts,
 * online-mode authentication and bans.
 */
public class LauncherGuard implements DedicatedServerModInitializer {
    public static final Logger LOGGER = LoggerFactory.getLogger("launcher_guard");

    /** Players approved during login, so we don't ask the backend twice. */
    private final Set<UUID> approved = ConcurrentHashMap.newKeySet();

    @Override
    public void onInitializeServer() {
        GuardConfig config;
        try {
            config = GuardConfig.loadOrCreate(
                    FabricLoader.getInstance().getConfigDir().resolve("launcher-guard.json"));
        } catch (IOException e) {
            LOGGER.error("Could not read config/launcher-guard.json; the guard is OFF.", e);
            return;
        }
        if (!config.enabled) {
            LOGGER.warn("Launcher guard is disabled in config/launcher-guard.json.");
            return;
        }
        if (!config.isComplete()) {
            LOGGER.error("Set backendUrl and apiKey in config/launcher-guard.json; the guard is OFF.");
            return;
        }

        GuardClient client = new GuardClient(config);
        LOGGER.info("Launcher guard is active (backend: {}).", config.backendUrl);

        // During login: the player's identity is already verified, but they are not in the world yet.
        ServerLoginConnectionEvents.QUERY_START.register((handler, server, sender, synchronizer) -> {
            GameProfile profile =
                    ((ServerLoginPacketListenerImplAccessor) handler).launcherGuard$getAuthenticatedProfile();
            if (profile == null) {
                return; // checked again on join below
            }
            CompletableFuture<Void> done = client.check(profile.getId()).thenCompose(decision -> {
                if (decision.allowed()) {
                    approved.add(profile.getId());
                    return CompletableFuture.completedFuture(null);
                }
                LOGGER.info("Kicking {} at login: {}", profile.getName(), decision.message());
                // Disconnect on the server thread, and only then let the login continue.
                return CompletableFuture.runAsync(
                        () -> handler.disconnect(Component.literal(decision.message())), server);
            });
            synchronizer.waitFor(done);
        });

        // Safety net: if the login check could not run, check right after joining.
        ServerPlayConnectionEvents.JOIN.register((handler, sender, server) -> {
            UUID id = handler.getPlayer().getUUID();
            if (approved.remove(id)) {
                return;
            }
            client.check(id).thenAccept(decision -> {
                if (!decision.allowed()) {
                    server.execute(() -> handler.disconnect(Component.literal(decision.message())));
                }
            });
        });
    }
}
