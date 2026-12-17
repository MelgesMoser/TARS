package app.tars.api.security;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

@RestController
@RequestMapping("/api/account")
public class AccountController {
    private final UserRepository users;

    public AccountController(UserRepository users) { this.users = users; }

    @GetMapping("/profile")
    @Transactional(readOnly = true)
    public UserResponse profile(@org.springframework.security.core.annotation.AuthenticationPrincipal Jwt jwt) {
        return UserResponse.from(findUser(jwt));
    }

    @PutMapping("/profile")
    @Transactional
    public UserResponse update(@org.springframework.security.core.annotation.AuthenticationPrincipal Jwt jwt,
                               @Valid @RequestBody ProfileUpdate request) {
        UserEntity user = findUser(jwt);
        user.updateProfile(request.displayName(), request.course(), request.institution(), request.avatarUrl());
        return UserResponse.from(user);
    }

    private UserEntity findUser(Jwt jwt) {
        return users.findById(UUID.fromString(jwt.getSubject())).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Conta não encontrada."));
    }

    public record ProfileUpdate(@NotBlank @Size(min = 2, max = 120) String displayName,
                                @Size(max = 160) String course,
                                @Size(max = 160) String institution,
                                @Size(max = 1000) String avatarUrl) { }
}
