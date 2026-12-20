package com.mclauncher.guard;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class GuardClientTest {
    @Test
    void allowsWhenBackendSaysSo() {
        assertTrue(GuardClient.parse(200, "{\"allowed\":true}").allowed());
    }

    @Test
    void passesTheBackendMessageOn() {
        Decision d = GuardClient.parse(200, "{\"allowed\":false,\"message\":\"Use the launcher\"}");
        assertFalse(d.allowed());
        assertEquals("Use the launcher", d.message());
    }

    @Test
    void failsClosedOnErrors() {
        assertFalse(GuardClient.parse(500, "oops").allowed());
        assertFalse(GuardClient.parse(401, "{\"allowed\":true}").allowed());
        assertFalse(GuardClient.parse(200, "not json").allowed());
        assertEquals(GuardClient.UNREACHABLE, GuardClient.parse(503, "").message());
    }
}
