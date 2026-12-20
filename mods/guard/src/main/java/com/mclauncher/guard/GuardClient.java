package com.mclauncher.guard;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

/** Asks the backend whether a player may join. Never blocks the server thread. */
public class GuardClient {
    static final String UNREACHABLE =
            "Could not verify your launcher right now. Please try again in a minute.";

    private final GuardConfig config;
    private final HttpClient http;

    public GuardClient(GuardConfig config) {
        this.config = config;
        this.http = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(config.timeoutSeconds))
                .build();
    }

    public CompletableFuture<Decision> check(UUID player) {
        String uuid = player.toString().replace("-", "");
        HttpRequest request = HttpRequest.newBuilder(URI.create(config.checkUrl(uuid)))
                .timeout(Duration.ofSeconds(config.timeoutSeconds))
                .header("X-Guard-Key", config.apiKey)
                .GET()
                .build();
        return http.sendAsync(request, HttpResponse.BodyHandlers.ofString())
                .thenApply(res -> parse(res.statusCode(), res.body()))
                // Fail closed: if we cannot ask the backend, the player cannot join.
                .exceptionally(err -> {
                    LauncherGuard.LOGGER.warn("Guard check failed for {}: {}", player, err.toString());
                    return Decision.deny(UNREACHABLE);
                });
    }

    /** Turns the backend's HTTP response into a decision. */
    static Decision parse(int status, String body) {
        if (status != 200) {
            LauncherGuard.LOGGER.warn("Guard check returned HTTP {}: {}", status, body);
            return Decision.deny(UNREACHABLE);
        }
        try {
            JsonObject json = JsonParser.parseString(body).getAsJsonObject();
            if (json.has("allowed") && json.get("allowed").getAsBoolean()) {
                return Decision.allow();
            }
            String message = json.has("message") ? json.get("message").getAsString() : "Access denied.";
            return Decision.deny(message);
        } catch (RuntimeException e) {
            return Decision.deny(UNREACHABLE);
        }
    }
}
