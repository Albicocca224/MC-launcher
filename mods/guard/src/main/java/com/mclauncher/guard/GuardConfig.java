package com.mclauncher.guard;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * Settings read from config/launcher-guard.json on the Minecraft server.
 * The file is created with empty values on first start; fill them in and restart.
 */
public class GuardConfig {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();

    /** Backend base URL, e.g. "https://mc.example.com" (no trailing slash needed). */
    public String backendUrl = "";
    /** Same value as GUARD_API_KEY in the backend's .env. */
    public String apiKey = "";
    /** Set to false to temporarily let everyone in (e.g. while debugging). */
    public boolean enabled = true;
    /** Seconds to wait for the backend before giving up. */
    public int timeoutSeconds = 5;

    public boolean isComplete() {
        return backendUrl != null && !backendUrl.isBlank() && apiKey != null && !apiKey.isBlank();
    }

    public String checkUrl(String uuidWithoutDashes) {
        String base = backendUrl.endsWith("/") ? backendUrl.substring(0, backendUrl.length() - 1) : backendUrl;
        return base + "/api/guard/check?uuid=" + uuidWithoutDashes;
    }

    public static GuardConfig parse(String json) {
        GuardConfig config = GSON.fromJson(json, GuardConfig.class);
        return config == null ? new GuardConfig() : config;
    }

    /** Loads the config, writing a default file first if there is none. */
    public static GuardConfig loadOrCreate(Path file) throws IOException {
        if (!Files.exists(file)) {
            Files.createDirectories(file.getParent());
            Files.writeString(file, GSON.toJson(new GuardConfig()));
        }
        return parse(Files.readString(file));
    }
}
