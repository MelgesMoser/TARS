package app.tars.api.security;

import java.time.Instant;
import java.util.UUID;

public record UserResponse(UUID id, String email, String displayName, String course, String institution, String avatarUrl, Instant createdAt) {
    public static UserResponse from(UserEntity user) {
        return new UserResponse(user.getId(), user.getEmail(), user.getDisplayName(), user.getCourse(), user.getInstitution(), user.getAvatarUrl(), user.getCreatedAt());
    }
}
