package com.mclauncher.guard;

/** The backend's answer: may this player join, and if not, what to tell them. */
public record Decision(boolean allowed, String message) {
    public static Decision allow() {
        return new Decision(true, "");
    }

    public static Decision deny(String message) {
        return new Decision(false, message);
    }
}
