package com.mclauncher.guard.mixin;

import com.mojang.authlib.GameProfile;
import net.minecraft.server.network.ServerLoginPacketListenerImpl;
import org.jetbrains.annotations.Nullable;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/**
 * Lets us read the (already authenticated) profile of a player who is still logging in,
 * so we can check them before they enter the world.
 */
@Mixin(ServerLoginPacketListenerImpl.class)
public interface ServerLoginPacketListenerImplAccessor {
    @Accessor("authenticatedProfile")
    @Nullable
    GameProfile launcherGuard$getAuthenticatedProfile();
}
