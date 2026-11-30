package net.locode.platform.specialty.dto;

import java.io.Serializable;
import java.util.List;

/** Identity resolved by the platform, never reconstructed from knowledge operation input. */
public record SpecialtyActor(String id, List<String> roles, String channel) implements Serializable {
    private static final long serialVersionUID = 1L;

    public SpecialtyActor {
        roles = roles == null ? List.of() : List.copyOf(roles);
    }

    public boolean external() {
        return "mcp".equals(channel);
    }
}
