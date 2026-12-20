package com.mclauncher.guard;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class GuardConfigTest {
    @Test
    void buildsTheCheckUrl() {
        GuardConfig config = GuardConfig.parse("{\"backendUrl\":\"https://mc.example.com/\",\"apiKey\":\"k\"}");
        assertEquals("https://mc.example.com/api/guard/check?uuid=abc", config.checkUrl("abc"));
        assertTrue(config.isComplete());
    }

    @Test
    void createsADefaultFile(@TempDir Path dir) throws Exception {
        Path file = dir.resolve("config/launcher-guard.json");
        GuardConfig config = GuardConfig.loadOrCreate(file);
        assertTrue(Files.exists(file));
        assertFalse(config.isComplete());
        assertTrue(config.enabled);
    }
}
